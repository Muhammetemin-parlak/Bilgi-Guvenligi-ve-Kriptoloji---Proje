import { decryptBlock, encryptBlock, expandKey } from "./aes.ts";
import { assertByteLength } from "../common/bytes.ts";
import { AES_BLOCK_SIZE_BYTES, AES_IV_LENGTH_BYTES, AES_KEY_LENGTH_BYTES } from "../common/constants.ts";

/** Thrown when AES decryption or PKCS#7 padding validation fails (protocol code: DECRYPT_FAILED). */
export class AesDecryptError extends Error {
	readonly code = "DECRYPT_FAILED" as const;

	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "AesDecryptError";
	}
}

/**
 * PKCS#7 padding: always appends 1..16 bytes, each equal to the pad length.
 */
export function pkcs7Pad(data: Uint8Array): Uint8Array {
	const padLength = AES_BLOCK_SIZE_BYTES - (data.length % AES_BLOCK_SIZE_BYTES);
	const out = new Uint8Array(data.length + padLength);
	out.set(data);
	out.fill(padLength, data.length);
	return out;
}

/** Validates and strips PKCS#7 padding using constant-time byte accumulation. */
export function pkcs7Unpad(data: Uint8Array): Uint8Array {
	if (data.length === 0 || data.length % AES_BLOCK_SIZE_BYTES !== 0) {
		throw new AesDecryptError("Geçersiz dolgulu veri uzunluğu");
	}
	const padLength = data[data.length - 1] ?? 0;
	let invalid = padLength < 1 || padLength > AES_BLOCK_SIZE_BYTES ? 1 : 0;
	const checkCount = invalid ? 0 : padLength;
	for (let i = data.length - checkCount; i < data.length; i++) {
		invalid |= (data[i] ?? 0) ^ padLength;
	}
	if (invalid !== 0) {
		throw new AesDecryptError("Geçersiz PKCS#7 dolgusu");
	}
	return data.slice(0, data.length - padLength);
}

/**
 * Manual AES-128-CBC encryption with PKCS#7 padding.
 *   C[0] = E(P[0] XOR IV),   C[i] = E(P[i] XOR C[i-1])
 */
export function aesCbcEncrypt(
	plain: Uint8Array,
	key: Uint8Array,
	iv: Uint8Array,
): Uint8Array {
	assertByteLength(iv, AES_IV_LENGTH_BYTES, "IV");
	const roundKeys = expandKey(key);
	const padded = pkcs7Pad(plain);
	const out = new Uint8Array(padded.length);

	let previous = iv;
	for (let offset = 0; offset < padded.length; offset += AES_BLOCK_SIZE_BYTES) {
		const block = new Uint8Array(AES_BLOCK_SIZE_BYTES);
		for (let i = 0; i < AES_BLOCK_SIZE_BYTES; i++) {
			block[i] = (padded[offset + i] ?? 0) ^ (previous[i] ?? 0);
		}
		const cipherBlock = encryptBlock(block, roundKeys);
		out.set(cipherBlock, offset);
		previous = cipherBlock;
	}
	return out;
}

/**
 * Manual AES-128-CBC decryption with PKCS#7 padding validation.
 *   P[0] = D(C[0]) XOR IV,   P[i] = D(C[i]) XOR C[i-1]
 */
export function aesCbcDecrypt(
	cipher: Uint8Array,
	key: Uint8Array,
	iv: Uint8Array,
): Uint8Array {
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
	const roundKeys = expandKey(key);
	const out = new Uint8Array(cipher.length);

	let previous = iv;
	for (let offset = 0; offset < cipher.length; offset += AES_BLOCK_SIZE_BYTES) {
		const cipherBlock = cipher.slice(offset, offset + AES_BLOCK_SIZE_BYTES);
		const decrypted = decryptBlock(cipherBlock, roundKeys);
		for (let i = 0; i < AES_BLOCK_SIZE_BYTES; i++) {
			out[offset + i] = (decrypted[i] ?? 0) ^ (previous[i] ?? 0);
		}
		previous = cipherBlock;
	}
	return pkcs7Unpad(out);
}
