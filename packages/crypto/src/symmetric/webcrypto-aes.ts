import { AesDecryptError } from "./aes-cbc.ts";
import {
	assertByteLength,
	bytesToHex,
	getSubtleCrypto,
	toBufferSource,
} from "../common/bytes.ts";
import {
	AES_BLOCK_SIZE_BYTES,
	AES_IV_LENGTH_BYTES,
	AES_KEY_LENGTH_BYTES,
} from "../common/constants.ts";
import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";

async function importAesCbcKey(
	key: Uint8Array,
	usage: "encrypt" | "decrypt",
): Promise<CryptoKeyHandle> {
	return getSubtleCrypto().importKey(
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
	assertByteLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
	assertByteLength(iv, AES_IV_LENGTH_BYTES, "IV");

	const cryptoKey = await importAesCbcKey(key, "encrypt");
	const encrypted = await getSubtleCrypto().encrypt(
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
	if (cipher.length === 0 || cipher.length % AES_BLOCK_SIZE_BYTES !== 0) {
		throw new AesDecryptError("Şifreli veri uzunluğu 16'nın katı olmalı");
	}

	const cryptoKey = await importAesCbcKey(key, "decrypt");
	try {
		const decrypted = await getSubtleCrypto().decrypt(
			{ name: "AES-CBC", iv: toBufferSource(iv) },
			cryptoKey,
			toBufferSource(cipher),
		);
		return new Uint8Array(decrypted);
	} catch (error) {
		throw new AesDecryptError(
			error instanceof Error ? error.message : "AES çözme başarısız",
			{ cause: error },
		);
	}
}

/**
 * Browser- and Node-compatible lowercase hex SHA-256 digest via WebCrypto (`crypto.subtle`).
 */
export async function webCryptoSha256(data: Uint8Array): Promise<string> {
	const digest = await getSubtleCrypto().digest(
		"SHA-256",
		toBufferSource(data),
	);
	return bytesToHex(new Uint8Array(digest));
}
