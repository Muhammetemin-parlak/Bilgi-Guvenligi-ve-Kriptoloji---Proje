import {
	base64ToBytes,
	bytesToBase64,
	computeFileSha256,
} from "../lib/encoding.ts";
import type {
	CryptoBridge,
	FileChunkDecryptParams,
	FileChunkEncryptParams,
	FileChunkEncryptResult,
	FileTransferCryptoBridge,
	HandshakeBridge,
	HandshakeResult,
	IdentityBridge,
	MessageCryptoBridge,
	MessageDecryptParams,
	MessageEncryptParams,
	MessageEncryptResult,
	SignatureBridge,
} from "../transport/crypto-bridge.ts";

function createCryptoBridgeRequiredError(): Error {
	return new Error(
		"Güvenli mod işlemi için @kripto/crypto köprüsü bağlı değil. Lütfen kripto modülünü yükleyin.",
	);
}

/**
 * Test-only passthrough `CryptoBridge` stub: passes INSECURE payloads through
 * untouched and fails closed on SECURE operations.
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
			return { nonce: null, seq: null, payload: params.plaintext };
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
			return {
				nonce: null,
				seq: null,
				payloadBase64: bytesToBase64(params.chunk),
			};
		},
		async decryptChunk(params: FileChunkDecryptParams): Promise<Uint8Array> {
			if (params.mode === "SECURE") {
				throw createCryptoBridgeRequiredError();
			}
			return base64ToBytes(params.payloadBase64);
		},
		computeSha256: computeFileSha256,
	};

	const identity: IdentityBridge = {
		async getPublicKeyBase64(): Promise<string> {
			throw createCryptoBridgeRequiredError();
		},
		async getFingerprintHex(): Promise<string> {
			throw createCryptoBridgeRequiredError();
		},
	};

	const signatures: SignatureBridge = {
		async signBytes(): Promise<string> {
			throw createCryptoBridgeRequiredError();
		},
		async verifyBytes(): Promise<boolean> {
			return false;
		},
	};

	return { handshake, messages, files, identity, signatures };
}
