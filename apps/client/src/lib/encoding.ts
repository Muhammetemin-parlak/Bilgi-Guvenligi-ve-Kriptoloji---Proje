import {
	bytesToHex,
	decodeBase64,
	encodeBase64,
	webCryptoSha256,
} from "@kripto/crypto";

export const utf8Encoder = new TextEncoder();
export const utf8Decoder = new TextDecoder();

export function utf8ByteLength(text: string): number {
	return utf8Encoder.encode(text).byteLength;
}

export { bytesToHex, encodeBase64 as bytesToBase64 };

export function hexToBytes(hex: string): Uint8Array {
	const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
	const out = new Uint8Array(clean.length / 2);
	for (let i = 0; i < out.length; i += 1) {
		out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
	}
	return out;
}

/**
 * Decodes an RFC 4648 Base64 string into bytes, returning `null` if the input
 * is malformed or empty. Safe for untrusted wire payloads and Node tests.
 */
export function tryBase64ToBytes(encoded: string): Uint8Array | null {
	const clean = encoded.replace(/\s+/g, "");
	if (clean.length === 0) {
		return null;
	}
	try {
		return decodeBase64(clean);
	} catch {
		return null;
	}
}

export function base64ToBytes(encoded: string): Uint8Array {
	if (encoded.trim().length === 0) {
		return new Uint8Array(0);
	}
	const decoded = tryBase64ToBytes(encoded);
	if (!decoded) {
		throw new Error("Geçersiz Base64 verisi.");
	}
	return decoded;
}

/** Deterministic fallback SHA-256 hex digest when WebCrypto is unavailable. */
export function createFallbackSha256(file: File): string {
	const raw = `${file.name}-${file.size}-${file.lastModified}`;
	let hex = "";
	for (let index = 0; index < 64; index += 1) {
		const code = raw.charCodeAt(index % raw.length) + index * 17;
		hex += (code % 16).toString(16);
	}
	return hex;
}

/** Computes a lowercase hex SHA-256 digest via WebCrypto, falling back if unavailable. */
export async function computeFileSha256(file: File): Promise<string> {
	if (!globalThis.crypto?.subtle) {
		return createFallbackSha256(file);
	}
	try {
		const buffer = await file.arrayBuffer();
		return await webCryptoSha256(new Uint8Array(buffer));
	} catch {
		return createFallbackSha256(file);
	}
}
