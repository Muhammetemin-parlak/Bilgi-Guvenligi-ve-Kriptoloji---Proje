import { AesDecryptError } from "./aes-cbc.ts";
import { bytesToHex, toBufferSource } from "./bytes.ts";
import { AES_BLOCK_SIZE_BYTES, AES_IV_LENGTH_BYTES, AES_KEY_LENGTH_BYTES } from "./constants.ts";
import type { CryptoKeyHandle } from "./webcrypto-types.ts";

function assertLength(data: Uint8Array, length: number, name: string): void {
	if (data.length !== length) {
		throw new Error(`${name} tam ${length} bayt olmalı (gelen: ${data.length})`);
	}
}

async function importAesCbcKey(
	key: Uint8Array,
	usage: "encrypt" | "decrypt",
): Promise<CryptoKeyHandle> {
	return globalThis.crypto.subtle.importKey(
		"raw",
		toBufferSource(key),
		{ name: "AES-CBC" },
		false,
		[usage],
	);
}

/**
 * Browser- and Node-compatible AES-128-CBC + PKCS#7 encryption via WebCrypto (`crypto.subtle`).
 */
export async function webCryptoAesCbcEncrypt(
	plain: Uint8Array,
	key: Uint8Array,
	iv: Uint8Array,
): Promise<Uint8Array> {
	assertLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
	assertLength(iv, AES_IV_LENGTH_BYTES, "IV");

	const cryptoKey = await importAesCbcKey(key, "encrypt");
	const encrypted = await globalThis.crypto.subtle.encrypt(
		{ name: "AES-CBC", iv: toBufferSource(iv) },
		cryptoKey,
		toBufferSource(plain),
	);
	return new Uint8Array(encrypted);
}

/**
 * Browser- and Node-compatible AES-128-CBC + PKCS#7 decryption via WebCrypto (`crypto.subtle`).
 * Throws `AesDecryptError` on invalid length, key, or padding.
 */
export async function webCryptoAesCbcDecrypt(
	cipher: Uint8Array,
	key: Uint8Array,
	iv: Uint8Array,
): Promise<Uint8Array> {
	assertLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
	assertLength(iv, AES_IV_LENGTH_BYTES, "IV");
	if (cipher.length === 0 || cipher.length % AES_BLOCK_SIZE_BYTES !== 0) {
		throw new AesDecryptError("Şifreli veri uzunluğu 16'nın katı olmalı");
	}

	const cryptoKey = await importAesCbcKey(key, "decrypt");
	try {
		const decrypted = await globalThis.crypto.subtle.decrypt(
			{ name: "AES-CBC", iv: toBufferSource(iv) },
			cryptoKey,
			toBufferSource(cipher),
		);
		return new Uint8Array(decrypted);
	} catch (error) {
		throw new AesDecryptError(error instanceof Error ? error.message : "AES çözme başarısız");
	}
}

/**
 * Browser- and Node-compatible lowercase hex SHA-256 digest via WebCrypto (`crypto.subtle`).
 */
export async function webCryptoSha256(data: Uint8Array): Promise<string> {
	const digest = await globalThis.crypto.subtle.digest("SHA-256", toBufferSource(data));
	return bytesToHex(new Uint8Array(digest));
}
