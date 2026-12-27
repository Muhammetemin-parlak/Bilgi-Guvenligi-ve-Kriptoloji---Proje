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

/** Computes a lowercase hex SHA-256 digest via WebCrypto for a Blob/File or byte buffer. */
export async function computeFileSha256(
	input: Blob | Uint8Array,
): Promise<string> {
	if (!globalThis.crypto?.subtle) {
		throw new Error("SHA-256 hesaplamak için WebCrypto API kullanılamıyor.");
	}
	const bytes =
		input instanceof Uint8Array
			? input
			: new Uint8Array(await input.arrayBuffer());
	return webCryptoSha256(bytes);
}
