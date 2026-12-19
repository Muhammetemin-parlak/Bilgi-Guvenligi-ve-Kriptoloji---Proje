import { AesDecryptError, aesCbcDecrypt, aesCbcEncrypt } from "./aes-cbc.ts";
import { assertByteLength, randomBytes } from "../common/bytes.ts";
import { AES_IV_LENGTH_BYTES, AES_KEY_LENGTH_BYTES } from "../common/constants.ts";
import {
	webCryptoAesCbcDecrypt,
	webCryptoAesCbcEncrypt,
	webCryptoSha256,
} from "./webcrypto-aes.ts";

/** Selectable AES-128-CBC engine modes shared across client and server. */
export type AesEngineMode = "MANUAL" | "LIBRARY";

/**
 * Symmetric AES-128-CBC cipher engine offering two byte-identical backends:
 *  - MANUAL : dependency-free TypeScript AES-128-CBC (aes-cbc.ts)
 *  - LIBRARY: portable WebCrypto (`crypto.subtle`) via async APIs
 *
 * All operations are asynchronous so the shared layer never depends on
 * Node.js-only synchronous crypto primitives and behaves identically in
 * browsers and Node.js.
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

	/** Generates a fresh 16-byte cryptographically random IV. */
	generateIv(): Uint8Array {
		return randomBytes(AES_IV_LENGTH_BYTES);
	}

	/** Browser- and Node-portable async AES-128-CBC encryption via WebCrypto or Manual AES. */
	async encrypt(
		plain: Uint8Array,
		key: Uint8Array,
		iv: Uint8Array,
		mode: AesEngineMode = this.mode,
	): Promise<Uint8Array> {
		assertByteLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
		assertByteLength(iv, AES_IV_LENGTH_BYTES, "IV");

		if (mode === "MANUAL") {
			return aesCbcEncrypt(plain, key, iv);
		}
		return webCryptoAesCbcEncrypt(plain, key, iv);
	}

	/** Browser- and Node-portable async AES-128-CBC decryption; throws `AesDecryptError` on failure. */
	async decrypt(
		cipher: Uint8Array,
		key: Uint8Array,
		iv: Uint8Array,
		mode: AesEngineMode = this.mode,
	): Promise<Uint8Array> {
		if (key.length !== AES_KEY_LENGTH_BYTES) {
			throw new AesDecryptError(
				`AES-128 anahtarı tam ${AES_KEY_LENGTH_BYTES} bayt olmalı (gelen: ${key.length})`,
			);
		}
		if (iv.length !== AES_IV_LENGTH_BYTES) {
			throw new AesDecryptError(
				`IV tam ${AES_IV_LENGTH_BYTES} bayt olmalı (gelen: ${iv.length})`,
			);
		}

		if (mode === "MANUAL") {
			return aesCbcDecrypt(cipher, key, iv);
		}
		return webCryptoAesCbcDecrypt(cipher, key, iv);
	}

	/** Browser- and Node-portable async SHA-256 lowercase hex digest via WebCrypto. */
	async sha256(data: Uint8Array): Promise<string> {
		return webCryptoSha256(data);
	}
}
