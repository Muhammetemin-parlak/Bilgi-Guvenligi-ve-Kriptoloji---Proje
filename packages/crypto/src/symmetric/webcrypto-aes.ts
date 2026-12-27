import { AesDecryptError } from "./errors.ts";
import {
	assertByteLength,
	bytesToHex,
	getSubtleCrypto,
	toBufferSource,
} from "../common/bytes.ts";
import {
	AES_GCM_NONCE_LENGTH_BYTES,
	AES_GCM_TAG_LENGTH_BYTES,
	AES_KEY_LENGTH_BYTES,
} from "../common/constants.ts";
import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";

const GCM_TAG_LENGTH_BITS = AES_GCM_TAG_LENGTH_BYTES * 8;

async function importAesGcmKey(
	key: Uint8Array,
	usage: "encrypt" | "decrypt",
): Promise<CryptoKeyHandle> {
	return getSubtleCrypto().importKey(
		"raw",
		toBufferSource(key),
		{ name: "AES-GCM" },
		false,
		[usage],
	);
}

/**
 * Browser- and Node-compatible AES-128-GCM encryption via WebCrypto (`crypto.subtle`).
 * Returns `ciphertext || 16-byte tag` (the same layout as the manual engine).
 */
export async function webCryptoAesGcmEncrypt(
	plain: Uint8Array,
	key: Uint8Array,
	nonce: Uint8Array,
	aad: Uint8Array,
): Promise<Uint8Array> {
	assertByteLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
	assertByteLength(nonce, AES_GCM_NONCE_LENGTH_BYTES, "GCM nonce'u");

	const cryptoKey = await importAesGcmKey(key, "encrypt");
	const sealed = await getSubtleCrypto().encrypt(
		{
			name: "AES-GCM",
			iv: toBufferSource(nonce),
			additionalData: toBufferSource(aad),
			tagLength: GCM_TAG_LENGTH_BITS,
		},
		cryptoKey,
		toBufferSource(plain),
	);
	return new Uint8Array(sealed);
}

/**
 * Browser- and Node-compatible AES-128-GCM decryption via WebCrypto (`crypto.subtle`).
 * Any failure (bad tag, wrong key/nonce/AAD, bad length) becomes `AesDecryptError` (DECRYPT_FAILED).
 */
export async function webCryptoAesGcmDecrypt(
	sealed: Uint8Array,
	key: Uint8Array,
	nonce: Uint8Array,
	aad: Uint8Array,
): Promise<Uint8Array> {
	if (key.length !== AES_KEY_LENGTH_BYTES) {
		throw new AesDecryptError(
			`AES-128 anahtarı tam ${AES_KEY_LENGTH_BYTES} bayt olmalı (gelen: ${key.length})`,
		);
	}
	if (nonce.length !== AES_GCM_NONCE_LENGTH_BYTES) {
		throw new AesDecryptError(
			`GCM nonce'u tam ${AES_GCM_NONCE_LENGTH_BYTES} bayt olmalı (gelen: ${nonce.length})`,
		);
	}
	if (sealed.length < AES_GCM_TAG_LENGTH_BYTES) {
		throw new AesDecryptError("Şifreli veri en az 16 baytlık kimlik doğrulama etiketini içermeli");
	}

	const cryptoKey = await importAesGcmKey(key, "decrypt");
	try {
		const plain = await getSubtleCrypto().decrypt(
			{
				name: "AES-GCM",
				iv: toBufferSource(nonce),
				additionalData: toBufferSource(aad),
				tagLength: GCM_TAG_LENGTH_BITS,
			},
			cryptoKey,
			toBufferSource(sealed),
		);
		return new Uint8Array(plain);
	} catch (error) {
		throw new AesDecryptError("GCM kimlik doğrulama etiketi geçersiz", { cause: error });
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
