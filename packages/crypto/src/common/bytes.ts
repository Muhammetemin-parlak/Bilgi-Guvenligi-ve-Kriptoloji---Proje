import { decodeBase64Strict } from "@kripto/protocol";
import type { SubtleCryptoLike } from "./webcrypto-types.ts";

const MAX_RANDOM_CHUNK_BYTES = 65_536;
const utf8Encoder = new TextEncoder();

export function assertByteLength(
	data: Uint8Array,
	length: number,
	name: string,
): void {
	if (data.length !== length) {
		throw new Error(`${name} tam ${length} bayt olmalı (gelen: ${data.length})`);
	}
}

export function getSubtleCrypto(): SubtleCryptoLike {
	const subtle = globalThis.crypto?.subtle as SubtleCryptoLike | undefined;
	if (!subtle) {
		throw new Error(
			"WebCrypto (crypto.subtle) kullanılamıyor. Tarayıcıda güvenli bağlam (HTTPS veya localhost) gereklidir.",
		);
	}
	return subtle;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
	if (!Number.isInteger(length) || length < 0) {
		throw new RangeError(`Geçersiz rastgele bayt uzunluğu: ${length}`);
	}
	const out = new Uint8Array(length);
	for (let offset = 0; offset < length; offset += MAX_RANDOM_CHUNK_BYTES) {
		const sliceEnd = Math.min(offset + MAX_RANDOM_CHUNK_BYTES, length);
		globalThis.crypto.getRandomValues(out.subarray(offset, sliceEnd));
	}
	return out;
}

export function utf8(text: string): Uint8Array<ArrayBuffer> {
	return utf8Encoder.encode(text);
}

/** Unsigned big-endian byte array -> BigInt. */
export function bytesToBigInt(bytes: Uint8Array): bigint {
	let value = 0n;
	for (const byte of bytes) {
		value = (value << 8n) | BigInt(byte);
	}
	return value;
}

/** BigInt -> fixed-length unsigned big-endian byte array (left-padded with 0x00). */
export function bigIntToBytes(value: bigint, length: number): Uint8Array {
	if (value < 0n) {
		throw new RangeError("Negatif sayı bayt dizisine çevrilemez");
	}
	const out = new Uint8Array(length);
	let rest = value;
	for (let i = length - 1; i >= 0; i--) {
		out[i] = Number(rest & 0xffn);
		rest >>= 8n;
	}
	if (rest !== 0n) {
		throw new RangeError(`Sayı ${length} bayta sığmıyor`);
	}
	return out;
}

/** (base ^ exp) mod modulus — square-and-multiply modular exponentiation. */
export function modPow(base: bigint, exp: bigint, modulus: bigint): bigint {
	if (modulus <= 0n) {
		throw new RangeError("Modül pozitif tam sayı olmalı");
	}
	if (exp < 0n) {
		throw new RangeError("Üs negatif olamaz");
	}
	if (modulus === 1n) {
		return 0n;
	}
	let result = 1n;
	let b = ((base % modulus) + modulus) % modulus;
	let e = exp;
	while (e > 0n) {
		if (e & 1n) {
			result = (result * b) % modulus;
		}
		e >>= 1n;
		b = (b * b) % modulus;
	}
	return result;
}

/**
 * Copies a byte array into an ArrayBuffer-backed Uint8Array accepted by WebCrypto.
 */
export function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	return new Uint8Array(bytes);
}

/**
 * Sabit zamanlı bayt karşılaştırması: eşit uzunluktaki iki dizide ilk farkta ERKEN ÇIKMAZ.
 * GCM etiketi gibi gizli değerlerin karşılaştırılmasında zamanlama saldırısını önler.
 * Uzunluklar farklıysa false döner (uzunluk gizli değildir).
 */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) {
		diff |= (a[i] as number) ^ (b[i] as number);
	}
	return diff === 0;
}

/** Lowercase hex encoder (browser & Node compatible, zero Buffer dependency). */
export function bytesToHex(bytes: Uint8Array): string {
	let hex = "";
	for (let i = 0; i < bytes.length; i += 1) {
		hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
	}
	return hex;
}

/** Standard RFC 4648 Base64 encoder (browser & Node compatible, zero Buffer dependency). */
export function encodeBase64(bytes: Uint8Array): string {
	if (bytes.length === 0) {
		return "";
	}
	const chunks: string[] = [];
	const step = 0x8000;
	for (let offset = 0; offset < bytes.length; offset += step) {
		const slice = bytes.subarray(offset, offset + step);
		let binary = "";
		for (let i = 0; i < slice.length; i += 1) {
			binary += String.fromCharCode(slice[i] ?? 0);
		}
		chunks.push(binary);
	}
	return globalThis.btoa(chunks.join(""));
}

/** Concatenates multiple byte arrays into a single newly allocated Uint8Array. */
export function concatBytes(...parts: Uint8Array[]): Uint8Array {
	let total = 0;
	for (const part of parts) {
		total += part.byteLength;
	}
	const out = new Uint8Array(total);
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.byteLength;
	}
	return out;
}

/**
 * Strict RFC 4648 Base64 decoder (browser & Node compatible, zero Buffer dependency).
 * Rejects whitespace, non-canonical trailing padding bits, or invalid characters.
 */
export function decodeBase64(input: string): Uint8Array {
	if (input.length === 0) {
		return new Uint8Array(0);
	}
	const decoded = decodeBase64Strict(input);
	if (decoded === null) {
		throw new Error("Geçersiz Base64 verisi");
	}
	return decoded;
}
