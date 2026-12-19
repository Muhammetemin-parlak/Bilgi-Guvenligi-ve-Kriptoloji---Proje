import { toBufferSource, utf8 } from "./bytes.ts";
import { AES_KEY_LENGTH_BYTES, HKDF_INFO_PREFIX } from "./constants.ts";
import type { KeyExchangeMethod } from "./types.ts";

/**
 * Generic HKDF-SHA256 derivation (RFC 5869) accepting arbitrary salt, domain-separation
 * `info`, and output byte length.
 */
export async function deriveHkdfBytes(
	rawSecret: Uint8Array,
	salt: string | Uint8Array,
	info: string | Uint8Array,
	lengthBytes = AES_KEY_LENGTH_BYTES,
): Promise<Uint8Array> {
	const subtle = globalThis.crypto.subtle;
	const ikm = await subtle.importKey("raw", toBufferSource(rawSecret), "HKDF", false, ["deriveBits"]);
	const saltBytes = typeof salt === "string" ? utf8(salt) : toBufferSource(salt);
	const infoBytes = typeof info === "string" ? utf8(info) : toBufferSource(info);
	const bits = await subtle.deriveBits(
		{
			name: "HKDF",
			hash: "SHA-256",
			salt: saltBytes,
			info: infoBytes,
		},
		ikm,
		lengthBytes * 8,
	);
	return new Uint8Array(bits);
}

/**
 * Ham ortak sırdan (rawSecret) 16 baytlık AES-128 anahtarı türetir (HKDF-SHA256, RFC 5869).
 *
 *   IKM  = rawSecret
 *   Salt = UTF-8(saltOrClientId)
 *   Info = UTF-8("secure-chat-v1:" + method)
 *   L    = 16 bayt
 */
export async function deriveAesKey(
	rawSecret: Uint8Array,
	saltOrClientId: string | Uint8Array,
	method: KeyExchangeMethod,
): Promise<Uint8Array> {
	return deriveHkdfBytes(
		rawSecret,
		saltOrClientId,
		`${HKDF_INFO_PREFIX}${method}`,
		AES_KEY_LENGTH_BYTES,
	);
}
