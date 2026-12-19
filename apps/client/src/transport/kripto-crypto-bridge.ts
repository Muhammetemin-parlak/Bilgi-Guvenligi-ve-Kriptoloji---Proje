import {
	AES_KEY_LENGTH_BYTES,
	bytesToHex,
	CipherEngine,
	DEV_ROOT_CA_ISSUER,
	DEV_ROOT_CA_PUBLIC_KEY_BASE64,
	KeyExchangeOrchestrator,
	randomBytes,
	verifyCanonicalCertificate,
	verifyEcdsaP256Sha256Base64,
} from "@kripto/crypto";
import {
	buildFileChunkAad,
	buildHandshakeTranscriptBytes,
	buildHkdfInfo,
	buildMessageAad,
	handshakeCompleteResponseSchema,
	handshakeServerKeyResponseSchema,
} from "@kripto/protocol";
import {
	computePublicKeyFingerprintHex,
	getClientFingerprintHex,
	getClientPublicKeyBase64,
	signWithClientIdentity,
} from "../lib/client-identity.ts";
import {
	base64ToBytes,
	bytesToBase64,
	utf8Decoder,
	utf8Encoder,
} from "../lib/encoding.ts";
import type {
	CryptoBridge,
	FileChunkDecryptParams,
	FileChunkEncryptParams,
	FileChunkEncryptResult,
	FileTransferCryptoBridge,
	HandshakeBridge,
	HandshakeParams,
	HandshakeResult,
	IdentityBridge,
	MessageCryptoBridge,
	MessageDecryptParams,
	MessageEncryptParams,
	MessageEncryptResult,
	ServerTrustInfo,
	SignatureBridge,
} from "./crypto-bridge.ts";
import { createAbortError } from "./parsers.ts";

function throwIfAborted(signal?: AbortSignal): void {
	if (signal?.aborted) {
		throw createAbortError("El sıkışma iptal edildi.");
	}
}

function codedError(message: string, code: string): Error {
	const error = new Error(message) as Error & { code: string };
	error.code = code;
	return error;
}

export interface KriptoCryptoBridgeOptions {
	/** Test seam: override the pinned dev Root CA public key (65 B Base64). */
	trustedRootPublicKeyBase64?: string;
	/** Test seam: expected certificate issuer. */
	expectedIssuer?: string;
}

/**
 * Real `@kripto/crypto` implementation of `CryptoBridge`:
 * - all 4 key exchange methods (`ECDH`, `DH-2048`, `RSA-2048`, `KYBER-768`)
 *   with server-certificate + transcript-signature verification and
 *   nonce-bound HKDF (`salt = clientNonce || serverNonce`),
 * - AES-128-GCM (AEAD) for messages and file chunks in both engines
 *   (`MANUAL` and `LIBRARY`), canonical AAD from `@kripto/protocol`, and
 *   directional monotonic `seq` counters (reset on every key install),
 * - a persistent non-extractable ECDSA P-256 device identity (IndexedDB).
 */
export function createKriptoCryptoBridge(
	options: KriptoCryptoBridgeOptions = {},
): CryptoBridge {
	const orchestrator = new KeyExchangeOrchestrator();
	const cipherEngine = new CipherEngine("LIBRARY");
	const trustedRootPublicKeyBase64 =
		options.trustedRootPublicKeyBase64 ?? DEV_ROOT_CA_PUBLIC_KEY_BASE64;
	const expectedIssuer = options.expectedIssuer ?? DEV_ROOT_CA_ISSUER;
	let sessionAesKey: Uint8Array | null = null;
	let sendSeq = 0;
	let recvSeq = 0;
	// Serializes encrypt/decrypt work so `seq` assignment order always
	// matches WebSocket wire order even though WebCrypto is asynchronous.
	let cryptoQueue: Promise<unknown> = Promise.resolve();

	const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
		const run = cryptoQueue.then(operation, operation);
		cryptoQueue = run.catch(() => undefined);
		return run;
	};

	const resetCounters = (): void => {
		sendSeq = 0;
		recvSeq = 0;
	};

	const clearSessionKey = (): void => {
		if (sessionAesKey) {
			sessionAesKey.fill(0);
			sessionAesKey = null;
		}
	};

	const requireSessionKey = (): Uint8Array => {
		if (sessionAesKey?.byteLength !== AES_KEY_LENGTH_BYTES) {
			throw new Error(
				"Güvenli mod işlemi için önce sunucuyla el sıkışma tamamlanmalıdır.",
			);
		}
		return sessionAesKey;
	};

	const verifyServerCertificate = async (
		cert: unknown,
	): Promise<{
		subjectId: string;
		issuer: string;
		publicKeyBase64: string;
		fingerprintHex: string;
		issuedAt: number;
		expiresAt: number;
	}> => {
		try {
			return await verifyCanonicalCertificate(cert, {
				trustedRootPublicKeyBase64,
				expectedIssuer,
				expectedRole: "server",
			});
		} catch {
			throw codedError(
				"Sunucu sertifikası doğrulanamadı (geçersiz veya süresi dolmuş).",
				"INVALID_CERT",
			);
		}
	};

	const runHandshake = async (
		params: HandshakeParams,
	): Promise<HandshakeResult> => {
		throwIfAborted(params.signal);
		const clientId = params.clientId?.trim() || "client";
		// 32-byte handshake nonce; never reuse the 12-byte GCM nonce generator.
		const clientNonceBytes = randomBytes(32);
		const clientNonce = bytesToBase64(clientNonceBytes);
		let rawSecret: Uint8Array | null = null;

		try {
			await params.rpc.request(
				"session.set-mode",
				{ mode: "SECURE" },
				{ signal: params.signal },
			);

			let serverPublicKey: Uint8Array | null = null;
			let serverKeyGenMs = 0;
			let firstServerNonce: string | null = null;
			let firstCert: unknown = null;
			let firstServerPublicKeyBase64: string | null = null;

			if (orchestrator.requiresServerKeyRound(params.method)) {
				const rawRes = await params.rpc.request(
					"handshake.server-key",
					{ method: params.method, clientNonce },
					{ signal: params.signal },
				);
				const parsedRes = handshakeServerKeyResponseSchema.safeParse(rawRes);
				if (!parsedRes.success) {
					throw codedError(
						"Sunucu açık anahtar yanıtı geçersiz.",
						"INVALID_PAYLOAD",
					);
				}
				// Certificate is verified before anything derived from it is trusted.
				await verifyServerCertificate(parsedRes.data.serverCert);
				serverPublicKey = base64ToBytes(parsedRes.data.serverPublicKey);
				serverKeyGenMs = parsedRes.data.keyGenMs;
				firstServerNonce = parsedRes.data.serverNonce;
				firstCert = parsedRes.data.serverCert;
				firstServerPublicKeyBase64 = parsedRes.data.serverPublicKey;
			}

			throwIfAborted(params.signal);

			const strategy = orchestrator.getStrategy(params.method);
			const clientStartedAt = performance.now();
			const begin = await strategy.clientBegin(serverPublicKey);

			throwIfAborted(params.signal);

			const clientPayloadBase64 = bytesToBase64(begin.clientPayload);
			const rawComplete = await params.rpc.request(
				"handshake.complete",
				{
					method: params.method,
					clientPayload: clientPayloadBase64,
					clientNonce,
				},
				{ signal: params.signal },
			);
			const parsedComplete =
				handshakeCompleteResponseSchema.safeParse(rawComplete);
			if (!parsedComplete.success) {
				throw codedError(
					"El sıkışma tamamlama yanıtı geçersiz.",
					"INVALID_PAYLOAD",
				);
			}
			const complete = parsedComplete.data;

			const certInfo = await verifyServerCertificate(complete.serverCert);
			if (firstServerNonce !== null) {
				const sameCert =
					JSON.stringify(firstCert) === JSON.stringify(complete.serverCert);
				if (!sameCert || complete.serverNonce !== firstServerNonce) {
					throw codedError(
						"Sunucu sertifikası el sıkışma turları arasında değişti.",
						"INVALID_CERT",
					);
				}
			}

			const serverPublicKeyBase64 =
				firstServerPublicKeyBase64 ?? complete.serverPayload;
			if (serverPublicKeyBase64 === null) {
				throw codedError(
					"Sunucu açık anahtarı yanıtta eksik.",
					"INVALID_PAYLOAD",
				);
			}

			const transcriptBytes = buildHandshakeTranscriptBytes({
				method: params.method,
				clientId,
				clientNonce,
				serverNonce: complete.serverNonce,
				serverPublicKeyBase64,
				clientPayloadBase64,
				serverCertSignatureBase64: complete.serverCert.signatureBase64,
			});
			const transcriptOk = await verifyEcdsaP256Sha256Base64(
				complete.serverCert.publicKeyBase64,
				transcriptBytes,
				complete.transcriptSignature,
			).catch(() => false);
			if (!transcriptOk) {
				throw codedError(
					"Sunucunun el sıkışma imzası doğrulanamadı.",
					"INVALID_SIGNATURE",
				);
			}

			const serverPayload =
				complete.serverPayload === null
					? null
					: base64ToBytes(complete.serverPayload);
			rawSecret = await strategy.clientFinish(begin.state, serverPayload);

			const serverNonceBytes = base64ToBytes(complete.serverNonce);
			if (serverNonceBytes.byteLength !== 32) {
				throw codedError("Sunucu nonce'u geçersiz.", "INVALID_PAYLOAD");
			}
			const salt = new Uint8Array(
				clientNonceBytes.byteLength + serverNonceBytes.byteLength,
			);
			salt.set(clientNonceBytes, 0);
			salt.set(serverNonceBytes, clientNonceBytes.byteLength);
			const info = buildHkdfInfo(params.method, clientId);
			const aesKey = await orchestrator.deriveAesKey(rawSecret, salt, info);
			rawSecret.fill(0);
			rawSecret = null;

			const clientElapsedMs = performance.now() - clientStartedAt;
			clearSessionKey();
			sessionAesKey = aesKey;
			resetCounters();

			const trust: ServerTrustInfo = {
				subjectId: certInfo.subjectId,
				issuer: certInfo.issuer,
				publicKeyBase64: certInfo.publicKeyBase64,
				fingerprintHex:
					certInfo.fingerprintHex ??
					(await computePublicKeyFingerprintHex(certInfo.publicKeyBase64)),
				issuedAt: certInfo.issuedAt,
				expiresAt: certInfo.expiresAt,
				verifiedAt: Date.now(),
			};

			const keyGenMs = Number.isFinite(complete.keyGenMs)
				? complete.keyGenMs
				: serverKeyGenMs;
			const exchangeMs = Number.isFinite(complete.exchangeMs)
				? complete.exchangeMs
				: clientElapsedMs;
			const packetBytes = Number.isFinite(complete.packetBytes)
				? complete.packetBytes
				: (serverPublicKey?.byteLength ?? serverPayload?.byteLength ?? 0) +
					begin.clientPayload.byteLength;

			return {
				sessionKeyHex: bytesToHex(aesKey),
				metrics: {
					method: params.method,
					keyGenMs,
					exchangeMs,
					packetBytes,
				},
				trust,
			};
		} catch (error) {
			rawSecret?.fill(0);
			// A failed handshake must never leave a usable key behind.
			clearSessionKey();
			resetCounters();
			throw error;
		}
	};

	const handshake: HandshakeBridge = {
		startHandshake: runHandshake,
		rekey: runHandshake,
	};

	const messages: MessageCryptoBridge = {
		async encryptMessage(
			params: MessageEncryptParams,
		): Promise<MessageEncryptResult> {
			if (params.mode === "INSECURE") {
				return { nonce: null, seq: null, payload: params.plaintext };
			}
			return enqueue(async () => {
				const key = requireSessionKey();
				const seq = sendSeq;
				const nonce = cipherEngine.generateNonce();
				const aad = buildMessageAad({
					messageId: params.messageId,
					roomId: params.roomId,
					from: params.from,
					mode: "SECURE",
					seq,
				});
				const plainBytes = utf8Encoder.encode(params.plaintext);
				try {
					const cipherBytes = await cipherEngine.encrypt(
						plainBytes,
						key,
						nonce,
						aad,
						params.aesEngine,
					);
					sendSeq += 1;
					return {
						nonce: bytesToBase64(nonce),
						seq,
						payload: bytesToBase64(cipherBytes),
					};
				} finally {
					plainBytes.fill(0);
				}
			});
		},

		async decryptMessage(params: MessageDecryptParams): Promise<string> {
			if (params.mode === "INSECURE") {
				return params.payload;
			}
			return enqueue(async () => {
				const key = requireSessionKey();
				if (!params.nonce) {
					throw new Error("Şifreli mesajda nonce eksik.");
				}
				if (params.seq === null) {
					throw codedError(
						"Şifreli mesajda sıra numarası (seq) eksik.",
						"DECRYPT_FAILED",
					);
				}
				if (!params.history && params.seq !== recvSeq) {
					throw codedError(
						"Mesaj sıra numarası beklenenden farklı (tekrar oynatma veya sıra bozulması).",
						"DECRYPT_FAILED",
					);
				}
				const nonce = base64ToBytes(params.nonce);
				const cipherBytes = base64ToBytes(params.payload);
				const aad = buildMessageAad({
					messageId: params.messageId,
					roomId: params.roomId,
					from: params.from,
					mode: "SECURE",
					seq: params.seq,
				});
				const plainBytes = await cipherEngine.decrypt(
					cipherBytes,
					key,
					nonce,
					aad,
					params.aesEngine,
				);
				if (!params.history) {
					recvSeq += 1;
				}
				return utf8Decoder.decode(plainBytes);
			});
		},
	};

	const files: FileTransferCryptoBridge = {
		async encryptChunk(
			params: FileChunkEncryptParams,
		): Promise<FileChunkEncryptResult> {
			if (params.mode === "INSECURE") {
				return {
					nonce: null,
					seq: null,
					payloadBase64: bytesToBase64(params.chunk),
				};
			}
			return enqueue(async () => {
				const key = requireSessionKey();
				const seq = sendSeq;
				const nonce = cipherEngine.generateNonce();
				const aad = buildFileChunkAad({
					transferId: params.transferId,
					chunkIndex: params.chunkIndex,
					roomId: params.roomId,
					seq,
				});
				const cipherBytes = await cipherEngine.encrypt(
					params.chunk,
					key,
					nonce,
					aad,
					params.aesEngine,
				);
				sendSeq += 1;
				return {
					nonce: bytesToBase64(nonce),
					seq,
					payloadBase64: bytesToBase64(cipherBytes),
				};
			});
		},

		async decryptChunk(params: FileChunkDecryptParams): Promise<Uint8Array> {
			if (params.mode === "INSECURE") {
				return base64ToBytes(params.payloadBase64);
			}
			return enqueue(async () => {
				const key = requireSessionKey();
				if (!params.nonce) {
					throw new Error("Şifreli dosya parçasında nonce eksik.");
				}
				if (params.seq === null) {
					throw codedError(
						"Şifreli dosya parçasında sıra numarası (seq) eksik.",
						"DECRYPT_FAILED",
					);
				}
				if (params.seq !== recvSeq) {
					throw codedError(
						"Dosya parçası sıra numarası beklenenden farklı (tekrar oynatma veya sıra bozulması).",
						"DECRYPT_FAILED",
					);
				}
				const nonce = base64ToBytes(params.nonce);
				const cipherBytes = base64ToBytes(params.payloadBase64);
				const aad = buildFileChunkAad({
					transferId: params.transferId,
					chunkIndex: params.chunkIndex,
					roomId: params.roomId,
					seq: params.seq,
				});
				const plain = await cipherEngine.decrypt(
					cipherBytes,
					key,
					nonce,
					aad,
					params.aesEngine,
				);
				recvSeq += 1;
				return plain;
			});
		},

		async computeSha256(file: File): Promise<string> {
			const buffer = await file.arrayBuffer();
			return cipherEngine.sha256(new Uint8Array(buffer));
		},
	};

	const identity: IdentityBridge = {
		getPublicKeyBase64: () => getClientPublicKeyBase64(),
		getFingerprintHex: () => getClientFingerprintHex(),
	};

	const signatures: SignatureBridge = {
		async signBytes(bytes: Uint8Array): Promise<string> {
			const signature = await signWithClientIdentity(bytes);
			return bytesToBase64(signature);
		},
		async verifyBytes(
			publicKeyBase64: string,
			bytes: Uint8Array,
			signatureBase64: string,
		): Promise<boolean> {
			try {
				return await verifyEcdsaP256Sha256Base64(
					publicKeyBase64,
					bytes,
					signatureBase64,
				);
			} catch {
				return false;
			}
		},
	};

	return { handshake, messages, files, identity, signatures };
}
