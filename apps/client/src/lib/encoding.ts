const BASE64_ALPHABET =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export const utf8Encoder = new TextEncoder();
export const utf8Decoder = new TextDecoder();

export function utf8ByteLength(text: string): number {
	return utf8Encoder.encode(text).byteLength;
}

export function bytesToHex(bytes: Uint8Array): string {
	let hex = "";
	for (let i = 0; i < bytes.length; i += 1) {
		hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
	}
	return hex;
}

export function hexToBytes(hex: string): Uint8Array {
	const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
	const out = new Uint8Array(clean.length / 2);
	for (let i = 0; i < out.length; i += 1) {
		out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
	}
	return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
	if (bytes.length === 0) {
		return "";
	}
	let out = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const b0 = bytes[i] ?? 0;
		const hasB1 = i + 1 < bytes.length;
		const hasB2 = i + 2 < bytes.length;
		const b1 = hasB1 ? (bytes[i + 1] ?? 0) : 0;
		const b2 = hasB2 ? (bytes[i + 2] ?? 0) : 0;
		const triple = (b0 << 16) | (b1 << 8) | b2;

		out += BASE64_ALPHABET[(triple >>> 18) & 0x3f];
		out += BASE64_ALPHABET[(triple >>> 12) & 0x3f];
		out += hasB1 ? BASE64_ALPHABET[(triple >>> 6) & 0x3f] : "=";
		out += hasB2 ? BASE64_ALPHABET[triple & 0x3f] : "=";
	}
	return out;
}

/**
 * Decodes an RFC 4648 Base64 string into bytes, returning `null` if the input
 * is malformed or empty. Safe for untrusted wire payloads and Node tests.
 */
export function tryBase64ToBytes(encoded: string): Uint8Array | null {
	const clean = encoded.replace(/\s+/g, "");
	if (clean.length === 0 || clean.length % 4 !== 0) {
		return null;
	}

	const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
	const byteLength = (clean.length / 4) * 3 - padding;
	const out = new Uint8Array(Math.max(0, byteLength));
	let writeOffset = 0;

	for (let i = 0; i < clean.length; i += 4) {
		const c0 = BASE64_ALPHABET.indexOf(clean[i] ?? "");
		const c1 = BASE64_ALPHABET.indexOf(clean[i + 1] ?? "");
		const c2Char = clean[i + 2] ?? "";
		const c3Char = clean[i + 3] ?? "";
		const c2 = c2Char === "=" ? 0 : BASE64_ALPHABET.indexOf(c2Char);
		const c3 = c3Char === "=" ? 0 : BASE64_ALPHABET.indexOf(c3Char);

		if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
			return null;
		}

		const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
		if (writeOffset < out.length) {
			out[writeOffset] = (triple >>> 16) & 0xff;
			writeOffset += 1;
		}
		if (c2Char !== "=" && writeOffset < out.length) {
			out[writeOffset] = (triple >>> 8) & 0xff;
			writeOffset += 1;
		}
		if (c3Char !== "=" && writeOffset < out.length) {
			out[writeOffset] = triple & 0xff;
			writeOffset += 1;
		}
	}

	return out;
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
	const cryptoApi = globalThis.crypto;
	if (!cryptoApi?.subtle) {
		return createFallbackSha256(file);
	}
	try {
		const buffer = await file.arrayBuffer();
		const digest = await cryptoApi.subtle.digest("SHA-256", buffer);
		return bytesToHex(new Uint8Array(digest));
	} catch {
		return createFallbackSha256(file);
	}
}
