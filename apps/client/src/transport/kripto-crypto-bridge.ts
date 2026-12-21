import {
	AES_KEY_LENGTH_BYTES,
	CipherEngine,
	DEV_ROOT_CA_ISSUER,
	DEV_ROOT_CA_PUBLIC_KEY_BASE64,
	KeyExchangeOrchestrator,
	verifyEcdsaP256Sha256Base64,
} from "@kripto/crypto";
import {
	type AesEngine,
	buildFileChunkAad,
	buildMessageAad,
} from "@kripto/protocol";
import {
	getClientFingerprintHex,
	getClientPublicKeyBase64,
	signWithClientIdentity,
} from "../lib/client-identity.ts";
import {
	base64ToBytes,
	bytesToBase64,
	computeFileSha256,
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
	SignatureBridge,
} from "./crypto-bridge.ts";
import { executeSignedHandshake } from "./handshake-client.ts";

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
 * Production `@kripto/crypto` implementation of `CryptoBridge`:
 * - 4 key exchange methods with pinned Root CA certificate + transcript signature verification,
 * - AES-128-GCM (MANUAL & LIBRARY) with canonical AAD, directional `seq`, and nonce-reuse guards,
 * - persistent non-extractable ECDSA P-256 device identity backed by IndexedDB.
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
	const seenRecvNonces = new Set<string>();
	// Serializes encrypt/decrypt work so `seq` assignment order always matches wire order.
	let cryptoQueue: Promise<unknown> = Promise.resolve();

	const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
		const run = cryptoQueue.then(operation, operation);
		cryptoQueue = run.catch(() => undefined);
		return run;
	};

	const resetCounters = (): void => {
		sendSeq = 0;
		recvSeq = 0;
		seenRecvNonces.clear();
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

	const sealFrame = (
		plainBytes: Uint8Array,
		aesEngine: AesEngine,
		buildAad: (seq: number) => Uint8Array,
		zeroPlainAfter = false,
	): Promise<{ nonce: string; seq: number; payloadBase64: string }> =>
		enqueue(async () => {
			const key = requireSessionKey();
			const seq = sendSeq;
			const nonce = cipherEngine.generateNonce();
			const aad = buildAad(seq);
			try {
				const cipherBytes = await cipherEngine.encrypt(
					plainBytes,
					key,
					nonce,
					aad,
					aesEngine,
				);
				sendSeq += 1;
				return {
					nonce: bytesToBase64(nonce),
					seq,
					payloadBase64: bytesToBase64(cipherBytes),
				};
			} finally {
				if (zeroPlainAfter) {
					plainBytes.fill(0);
				}
			}
		});

	const openFrame = (params: {
		nonceBase64: string | null;
		seq: number | null;
		payloadBase64: string;
		aesEngine: AesEngine;
		buildAad: (seq: number) => Uint8Array;
		frameLabel: string;
		history?: boolean;
	}): Promise<Uint8Array> =>
		enqueue(async () => {
			const key = requireSessionKey();
			if (!params.nonceBase64) {
				throw codedError(
					`Şifreli ${params.frameLabel} içinde nonce eksik.`,
					"DECRYPT_FAILED",
				);
			}
			if (params.seq === null) {
				throw codedError(
					`Şifreli ${params.frameLabel} içinde sıra numarası (seq) eksik.`,
					"DECRYPT_FAILED",
				);
			}
			if (!params.history && params.seq !== recvSeq) {
				throw codedError(
					`Sıra numarası beklenenden farklı (tekrar oynatma veya sıra bozulması): ${params.frameLabel}.`,
					"DECRYPT_FAILED",
				);
			}
			if (!params.history && seenRecvNonces.has(params.nonceBase64)) {
				throw codedError(
					`Aynı oturum anahtarıyla daha önce kullanılan ${params.frameLabel} nonce'u tekrar gönderildi.`,
					"DECRYPT_FAILED",
				);
			}
			const nonce = base64ToBytes(params.nonceBase64);
			const cipherBytes = base64ToBytes(params.payloadBase64);
			const aad = params.buildAad(params.seq);
			const plainBytes = await cipherEngine.decrypt(
				cipherBytes,
				key,
				nonce,
				aad,
				params.aesEngine,
			);
			if (!params.history) {
				seenRecvNonces.add(params.nonceBase64);
				recvSeq += 1;
			} else if (params.seq >= recvSeq) {
				recvSeq = params.seq + 1;
			}
			return plainBytes;
		});

	const runHandshake = (params: HandshakeParams): Promise<HandshakeResult> =>
		executeSignedHandshake(params, {
			orchestrator,
			trustedRootPublicKeyBase64,
			expectedIssuer,
			onSessionKeyInstalled: (aesKey) => {
				clearSessionKey();
				sessionAesKey = aesKey;
				resetCounters();
			},
			onHandshakeFailed: () => {
				clearSessionKey();
				resetCounters();
			},
		});

	const handshake: HandshakeBridge = {
		startHandshake: (params) => runHandshake(params),
		rekey: (params) =>
			runHandshake({
				...params,
				skipSetMode: params.skipSetMode ?? sessionAesKey !== null,
			}),
	};

	const messages: MessageCryptoBridge = {
		async encryptMessage(
			params: MessageEncryptParams,
		): Promise<MessageEncryptResult> {
			if (params.mode === "INSECURE") {
				return { nonce: null, seq: null, payload: params.plaintext };
			}
			const sealed = await sealFrame(
				utf8Encoder.encode(params.plaintext),
				params.aesEngine,
				(seq) =>
					buildMessageAad({
						messageId: params.messageId,
						roomId: params.roomId,
						from: params.from,
						mode: "SECURE",
						seq,
					}),
				true,
			);
			return {
				nonce: sealed.nonce,
				seq: sealed.seq,
				payload: sealed.payloadBase64,
			};
		},

		async decryptMessage(params: MessageDecryptParams): Promise<string> {
			if (params.mode === "INSECURE") {
				return params.payload;
			}
			const plainBytes = await openFrame({
				nonceBase64: params.nonce,
				seq: params.seq,
				payloadBase64: params.payload,
				aesEngine: params.aesEngine,
				buildAad: (seq) =>
					buildMessageAad({
						messageId: params.messageId,
						roomId: params.roomId,
						from: params.from,
						mode: "SECURE",
						seq,
					}),
				frameLabel: "mesaj",
				history: params.history,
			});
			return utf8Decoder.decode(plainBytes);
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
			return sealFrame(params.chunk, params.aesEngine, (seq) =>
				buildFileChunkAad({
					transferId: params.transferId,
					chunkIndex: params.chunkIndex,
					roomId: params.roomId,
					seq,
				}),
			);
		},

		async decryptChunk(params: FileChunkDecryptParams): Promise<Uint8Array> {
			if (params.mode === "INSECURE") {
				return base64ToBytes(params.payloadBase64);
			}
			return openFrame({
				nonceBase64: params.nonce,
				seq: params.seq,
				payloadBase64: params.payloadBase64,
				aesEngine: params.aesEngine,
				buildAad: (seq) =>
					buildFileChunkAad({
						transferId: params.transferId,
						chunkIndex: params.chunkIndex,
						roomId: params.roomId,
						seq,
					}),
				frameLabel: "dosya parçası",
			});
		},

		computeSha256: computeFileSha256,
	};

	const identity: IdentityBridge = {
		getPublicKeyBase64: () => getClientPublicKeyBase64(),
		getFingerprintHex: () => getClientFingerprintHex(),
	};

	const signatures: SignatureBridge = {
		async signBytes(bytes: Uint8Array): Promise<string> {
			return bytesToBase64(await signWithClientIdentity(bytes));
		},
		verifyBytes: (publicKeyBase64, bytes, signatureBase64) =>
			verifyEcdsaP256Sha256Base64(publicKeyBase64, bytes, signatureBase64),
	};

	return { handshake, messages, files, identity, signatures };
}
