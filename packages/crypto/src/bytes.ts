export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(length);
	globalThis.crypto.getRandomValues(out);
	return out;
}

export function utf8(text: string): Uint8Array<ArrayBuffer> {
	return new TextEncoder().encode(text);
}

/** İşaretsiz big-endian bayt dizisi -> BigInt. */
export function bytesToBigInt(bytes: Uint8Array): bigint {
	let value = 0n;
	for (const byte of bytes) {
		value = (value << 8n) | BigInt(byte);
	}
	return value;
}

/** BigInt -> sabit uzunlukta işaretsiz big-endian bayt dizisi (solu 0x00 ile doldurulur). */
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

/** (base ^ exp) mod modulus — kare alıp çarpma (square-and-multiply). */
export function modPow(base: bigint, exp: bigint, modulus: bigint): bigint {
	let result = 1n;
	let b = base % modulus;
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
 * Bayt dizisini WebCrypto'nun kabul ettiği tipe (ArrayBuffer destekli) kopyalar.
 * (TypeScript, SharedArrayBuffer destekli dizileri WebCrypto'ya vermemize izin vermez.)
 */
export function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	return new Uint8Array(bytes);
}

/** Bayt dizisini küçük harfli onaltılık (hex) metne dönüştürür (tarayıcı uyumlu, Buffer kullanmaz). */
export function bytesToHex(bytes: Uint8Array): string {
	let hex = "";
	for (let i = 0; i < bytes.length; i += 1) {
		hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
	}
	return hex;
}
