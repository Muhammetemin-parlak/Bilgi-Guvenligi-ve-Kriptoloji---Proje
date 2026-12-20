import { aesGcmDecrypt, aesGcmEncrypt } from "./aes-gcm.ts";
import {
	webCryptoAesGcmDecrypt,
	webCryptoAesGcmEncrypt,
	webCryptoSha256,
} from "./webcrypto-aes.ts";
import { assertByteLength, randomBytes } from "../common/bytes.ts";
import { AES_GCM_NONCE_LENGTH_BYTES, AES_KEY_LENGTH_BYTES } from "../common/constants.ts";

/** Selectable AES-128-GCM engine modes shared across client and server. */
export type AesEngineMode = "MANUAL" | "LIBRARY";

/**
 * Symmetric AES-128-GCM (AEAD) cipher engine offering two byte-identical backends:
 *  - MANUAL : dependency-free TypeScript AES-128-GCM (CTR + GHASH, aes-gcm.ts)
 *  - LIBRARY: portable WebCrypto (`crypto.subtle`) AES-GCM with a 128-bit tag
 *
 * Both return `ciphertext || 16-byte tag` for the same key, nonce, AAD and plaintext.
 * The AAD (additional authenticated data) is authenticated but not encrypted; it binds the
 * visible envelope metadata (messageId, from, roomId, seq ...) to the ciphertext.
 *
 * All operations are asynchronous so the shared layer never depends on Node.js-only
 * synchronous primitives and behaves identically in browsers and Node.js.
 */
export class CipherEngine {
	private mode: AesEngineMode;

	constructor(mode: AesEngineMode = "MANUAL") {
		this.mode = mode;
	}

	getMode(): AesEngineMode {
		return this.mode;
	}

	setMode(mode: AesEngineMode): void {
		this.mode = mode;
	}

	/**
	 * Generates a fresh 12-byte cryptographically random GCM nonce.
	 * Must be called for EVERY encryption: reusing a (key, nonce) pair breaks GCM completely.
	 * (Not to be confused with the 32-byte handshake nonces.)
	 */
	generateNonce(): Uint8Array {
		return randomBytes(AES_GCM_NONCE_LENGTH_BYTES);
	}

	/** Encrypts and authenticates; returns `ciphertext || tag`. */
	async encrypt(
		plain: Uint8Array,
		key: Uint8Array,
		nonce: Uint8Array,
		aad: Uint8Array,
		mode: AesEngineMode = this.mode,
	): Promise<Uint8Array> {
		assertByteLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
		assertByteLength(nonce, AES_GCM_NONCE_LENGTH_BYTES, "GCM nonce'u");

		if (mode === "MANUAL") {
			return aesGcmEncrypt(plain, key, nonce, aad);
		}
		return webCryptoAesGcmEncrypt(plain, key, nonce, aad);
	}

	/** Verifies the tag and decrypts; throws `AesDecryptError` (DECRYPT_FAILED) on any failure. */
	async decrypt(
		sealed: Uint8Array,
		key: Uint8Array,
		nonce: Uint8Array,
		aad: Uint8Array,
		mode: AesEngineMode = this.mode,
	): Promise<Uint8Array> {
		if (mode === "MANUAL") {
			return aesGcmDecrypt(sealed, key, nonce, aad);
		}
		return webCryptoAesGcmDecrypt(sealed, key, nonce, aad);
	}

	/** Browser- and Node-portable async SHA-256 lowercase hex digest via WebCrypto. */
	async sha256(data: Uint8Array): Promise<string> {
		return webCryptoSha256(data);
	}
}
