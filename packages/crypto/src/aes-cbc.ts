import { decryptBlock, encryptBlock, expandKey } from "./aes.ts";

const BLOCK = 16;

/** AES çözme veya PKCS#7 doğrulaması başarısız olduğunda fırlatılır (protokol kodu: DECRYPT_FAILED). */
export class AesDecryptError extends Error {
	readonly code = "DECRYPT_FAILED";
}

function assertLength(data: Uint8Array, length: number, name: string): void {
	if (data.length !== length) {
		throw new Error(`${name} tam ${length} bayt olmalı (gelen: ${data.length})`);
	}
}

/**
 * PKCS#7 dolgusu: veri 16'nın tam katı olsa bile 1..16 bayt eklenir ve her eklenen
 * baytın değeri eklenen bayt sayısına eşittir (ör. 13 bayt veri -> 3 adet 0x03).
 */
export function pkcs7Pad(data: Uint8Array): Uint8Array {
	const padLength = BLOCK - (data.length % BLOCK);
	const out = new Uint8Array(data.length + padLength);
	out.set(data);
	out.fill(padLength, data.length);
	return out;
}

/** PKCS#7 dolgusunu doğrulayıp kaldırır; geçersizse AesDecryptError fırlatır. */
export function pkcs7Unpad(data: Uint8Array): Uint8Array {
	if (data.length === 0 || data.length % BLOCK !== 0) {
		throw new AesDecryptError("Geçersiz dolgulu veri uzunluğu");
	}
	const padLength = data[data.length - 1] as number;
	if (padLength < 1 || padLength > BLOCK) {
		throw new AesDecryptError("Geçersiz PKCS#7 dolgusu");
	}
	for (let i = data.length - padLength; i < data.length; i++) {
		if (data[i] !== padLength) {
			throw new AesDecryptError("Geçersiz PKCS#7 dolgusu");
		}
	}
	return data.slice(0, data.length - padLength);
}

/**
 * AES-128-CBC şifreleme (PKCS#7).
 *   C[0] = E(P[0] XOR IV),   C[i] = E(P[i] XOR C[i-1])
 */
export function aesCbcEncrypt(plain: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
	assertLength(iv, BLOCK, "IV");
	const roundKeys = expandKey(key);
	const padded = pkcs7Pad(plain);
	const out = new Uint8Array(padded.length);

	let previous = iv;
	for (let offset = 0; offset < padded.length; offset += BLOCK) {
		const block = new Uint8Array(BLOCK);
		for (let i = 0; i < BLOCK; i++) {
			block[i] = (padded[offset + i] as number) ^ (previous[i] as number);
		}
		const cipherBlock = encryptBlock(block, roundKeys);
		out.set(cipherBlock, offset);
		previous = cipherBlock;
	}
	return out;
}

/**
 * AES-128-CBC çözme (PKCS#7).
 *   P[0] = D(C[0]) XOR IV,   P[i] = D(C[i]) XOR C[i-1]
 */
export function aesCbcDecrypt(cipher: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
	assertLength(iv, BLOCK, "IV");
	if (cipher.length === 0 || cipher.length % BLOCK !== 0) {
		throw new AesDecryptError("Şifreli veri uzunluğu 16'nın katı olmalı");
	}
	const roundKeys = expandKey(key);
	const out = new Uint8Array(cipher.length);

	let previous = iv;
	for (let offset = 0; offset < cipher.length; offset += BLOCK) {
		const cipherBlock = cipher.slice(offset, offset + BLOCK);
		const decrypted = decryptBlock(cipherBlock, roundKeys);
		for (let i = 0; i < BLOCK; i++) {
			out[offset + i] = (decrypted[i] as number) ^ (previous[i] as number);
		}
		previous = cipherBlock;
	}
	return pkcs7Unpad(out);
}
