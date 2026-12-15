import {
	bytesToHex,
	CipherEngine,
	KeyExchangeOrchestrator,
} from "@kripto/crypto";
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
	MessageCryptoBridge,
	MessageDecryptParams,
	MessageEncryptParams,
	MessageEncryptResult,
} from "./crypto-bridge.ts";
import { createAbortError } from "./parsers.ts";

interface ServerKeyResponse {
	method: string;
	serverPublicKey: string;
	keyGenMs?: number;
}

interface HandshakeCompleteResponse {
	method: string;
	serverPayload: string | null;
	keyGenMs?: number;
	exchangeMs?: number;
	packetBytes?: number;
}

function throwIfAborted(signal?: AbortSignal): void {
	if (signal?.aborted) {
		throw createAbortError("El sıkışma iptal edildi.");
	}
}

/**
 * Real `@kripto/crypto` implementation of `CryptoBridge` supporting all 4 key
 * exchange methods (`ECDH`, `DH-2048`, `RSA-2048`, `KYBER-768`), both AES-128-CBC
 * engines (`MANUAL` and `LIBRARY` via WebCrypto), and WebCrypto SHA-256.
 */
export function createKriptoCryptoBridge(): CryptoBridge {
	const orchestrator = new KeyExchangeOrchestrator();
	const cipherEngine = new CipherEngine("LIBRARY");
	let sessionAesKey: Uint8Array | null = null;

	const requireSessionKey = (): Uint8Array => {
		if (sessionAesKey?.byteLength !== 16) {
			throw new Error(
				"Güvenli mod işlemi için önce sunucuyla el sıkışma tamamlanmalıdır.",
			);
		}
		return sessionAesKey;
	};

	const runHandshake = async (
		params: HandshakeParams,
	): Promise<HandshakeResult> => {
		throwIfAborted(params.signal);
		const clientId = params.clientId?.trim() || "client";

		await params.rpc.request(
			"session.set-mode",
			{ mode: "SECURE" },
			{ signal: params.signal },
		);

		let serverPublicKey: Uint8Array | null = null;
		let serverKeyGenMs = 0;

		if (orchestrator.requiresServerKeyRound(params.method)) {
			const res = await params.rpc.request<
				{ method: string },
				ServerKeyResponse
			>(
				"handshake.server-key",
				{ method: params.method },
				{ signal: params.signal },
			);
			serverPublicKey = base64ToBytes(res.serverPublicKey);
			if (typeof res.keyGenMs === "number" && Number.isFinite(res.keyGenMs)) {
				serverKeyGenMs = res.keyGenMs;
			}
		}

		throwIfAborted(params.signal);

		const strategy = orchestrator.getStrategy(params.method);
		const clientStartedAt = performance.now();
		const begin = await strategy.clientBegin(serverPublicKey);

		throwIfAborted(params.signal);

		const complete = await params.rpc.request<
			{ method: string; clientPayload: string },
			HandshakeCompleteResponse
		>(
			"handshake.complete",
			{
				method: params.method,
				clientPayload: bytesToBase64(begin.clientPayload),
			},
			{ signal: params.signal },
		);

		const serverPayload =
			complete.serverPayload === null
				? null
				: base64ToBytes(complete.serverPayload);
		const rawSecret = await strategy.clientFinish(begin.state, serverPayload);

		let aesKey: Uint8Array;
		try {
			aesKey = await orchestrator.deriveAesKey(
				rawSecret,
				clientId,
				params.method,
			);
		} finally {
			rawSecret.fill(0);
		}

		const clientElapsedMs = performance.now() - clientStartedAt;
		if (sessionAesKey) {
			sessionAesKey.fill(0);
		}
		sessionAesKey = aesKey;

		const keyGenMs =
			typeof complete.keyGenMs === "number" &&
			Number.isFinite(complete.keyGenMs)
				? complete.keyGenMs
				: serverKeyGenMs;
		const exchangeMs =
			typeof complete.exchangeMs === "number" &&
			Number.isFinite(complete.exchangeMs)
				? complete.exchangeMs
				: clientElapsedMs;
		const packetBytes =
			typeof complete.packetBytes === "number" &&
			Number.isFinite(complete.packetBytes)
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
		};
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
				return { iv: null, payload: params.plaintext };
			}
			const key = requireSessionKey();
			cipherEngine.setMode(params.aesEngine);
			const iv = cipherEngine.generateIv();
			const plainBytes = utf8Encoder.encode(params.plaintext);
			const cipherBytes = await cipherEngine.encryptAsync(plainBytes, key, iv);
			return {
				iv: bytesToBase64(iv),
				payload: bytesToBase64(cipherBytes),
			};
		},

		async decryptMessage(params: MessageDecryptParams): Promise<string> {
			if (params.mode === "INSECURE") {
				return params.payload;
			}
			const key = requireSessionKey();
			if (!params.iv) {
				throw new Error("Şifreli mesajda IV eksik.");
			}
			const iv = base64ToBytes(params.iv);
			const cipherBytes = base64ToBytes(params.payload);
			cipherEngine.setMode(params.aesEngine);
			const plainBytes = await cipherEngine.decryptAsync(cipherBytes, key, iv);
			return utf8Decoder.decode(plainBytes);
		},
	};

	const files: FileTransferCryptoBridge = {
		async encryptChunk(
			params: FileChunkEncryptParams,
		): Promise<FileChunkEncryptResult> {
			if (params.mode === "INSECURE") {
				return { iv: null, payloadBase64: bytesToBase64(params.chunk) };
			}
			const key = requireSessionKey();
			cipherEngine.setMode(params.aesEngine);
			const iv = cipherEngine.generateIv();
			const cipherBytes = await cipherEngine.encryptAsync(
				params.chunk,
				key,
				iv,
			);
			return {
				iv: bytesToBase64(iv),
				payloadBase64: bytesToBase64(cipherBytes),
			};
		},

		async decryptChunk(params: FileChunkDecryptParams): Promise<Uint8Array> {
			if (params.mode === "INSECURE") {
				return base64ToBytes(params.payloadBase64);
			}
			const key = requireSessionKey();
			if (!params.iv) {
				throw new Error("Şifreli dosya parçasında IV eksik.");
			}
			const iv = base64ToBytes(params.iv);
			const cipherBytes = base64ToBytes(params.payloadBase64);
			cipherEngine.setMode(params.aesEngine);
			return cipherEngine.decryptAsync(cipherBytes, key, iv);
		},

		async computeSha256(file: File): Promise<string> {
			const buffer = await file.arrayBuffer();
			return cipherEngine.sha256Async(new Uint8Array(buffer));
		},
	};

	return { handshake, messages, files };
}
