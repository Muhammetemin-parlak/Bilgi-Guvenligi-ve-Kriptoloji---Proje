import type {
	AesEngine,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import {
	base64ToBytes,
	bytesToBase64,
	computeFileSha256,
	createFallbackSha256,
} from "../lib/encoding.ts";
import type { HandshakeMetrics } from "../types/domain.ts";
import type { RpcSocket } from "./rpc-socket.ts";

export { base64ToBytes, bytesToBase64, createFallbackSha256 };

export interface HandshakeParams {
	method: KeyExchangeMethod;
	rpc: RpcSocket;
	clientId?: string;
	signal?: AbortSignal;
}

export interface HandshakeResult {
	sessionKeyHex: string;
	metrics: HandshakeMetrics;
}

export interface HandshakeBridge {
	startHandshake(params: HandshakeParams): Promise<HandshakeResult>;
	rekey(params: HandshakeParams): Promise<HandshakeResult>;
}

export interface MessageEncryptParams {
	plaintext: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
}

export interface MessageEncryptResult {
	iv: string | null;
	payload: string;
}

export interface MessageDecryptParams {
	iv: string | null;
	payload: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
}

export interface MessageCryptoBridge {
	encryptMessage(params: MessageEncryptParams): Promise<MessageEncryptResult>;
	decryptMessage(params: MessageDecryptParams): Promise<string>;
}

export interface FileChunkEncryptParams {
	chunk: Uint8Array;
	mode: SecurityMode;
	aesEngine: AesEngine;
}

export interface FileChunkEncryptResult {
	iv: string | null;
	payloadBase64: string;
}

export interface FileChunkDecryptParams {
	iv: string | null;
	payloadBase64: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
}

export interface FileTransferCryptoBridge {
	encryptChunk(params: FileChunkEncryptParams): Promise<FileChunkEncryptResult>;
	decryptChunk(params: FileChunkDecryptParams): Promise<Uint8Array>;
	computeSha256(file: File): Promise<string>;
}

export interface CryptoBridge {
	handshake: HandshakeBridge;
	messages: MessageCryptoBridge;
	files: FileTransferCryptoBridge;
}

function createCryptoBridgeRequiredError(): Error {
	return new Error(
		"Güvenli mod işlemi için @kripto/crypto köprüsü bağlı değil. Lütfen kripto modülünü yükleyin.",
	);
}

/**
 * Default bridge used before the real `@kripto/crypto` integration lands.
 *
 * INSECURE traffic passes through untouched, SHA-256 is calculated through
 * WebCrypto when available, and SECURE operations fail with an explicit
 * Turkish error instead of silently sending plaintext.
 */
export function createPassthroughCryptoBridge(): CryptoBridge {
	const handshake: HandshakeBridge = {
		async startHandshake(): Promise<HandshakeResult> {
			throw createCryptoBridgeRequiredError();
		},
		async rekey(): Promise<HandshakeResult> {
			throw createCryptoBridgeRequiredError();
		},
	};

	const messages: MessageCryptoBridge = {
		async encryptMessage(
			params: MessageEncryptParams,
		): Promise<MessageEncryptResult> {
			if (params.mode === "SECURE") {
				throw createCryptoBridgeRequiredError();
			}
			return { iv: null, payload: params.plaintext };
		},
		async decryptMessage(params: MessageDecryptParams): Promise<string> {
			if (params.mode === "SECURE") {
				throw createCryptoBridgeRequiredError();
			}
			return params.payload;
		},
	};

	const files: FileTransferCryptoBridge = {
		async encryptChunk(
			params: FileChunkEncryptParams,
		): Promise<FileChunkEncryptResult> {
			if (params.mode === "SECURE") {
				throw createCryptoBridgeRequiredError();
			}
			return { iv: null, payloadBase64: bytesToBase64(params.chunk) };
		},
		async decryptChunk(params: FileChunkDecryptParams): Promise<Uint8Array> {
			if (params.mode === "SECURE") {
				throw createCryptoBridgeRequiredError();
			}
			return base64ToBytes(params.payloadBase64);
		},
		computeSha256: computeFileSha256,
	};

	return { handshake, messages, files };
}
