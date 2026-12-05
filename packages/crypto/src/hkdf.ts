import { toBufferSource, utf8 } from "./bytes.ts";
import { AES_KEY_LENGTH_BYTES, HKDF_INFO_PREFIX } from "./constants.ts";
import type { KeyExchangeMethod } from "./types.ts";

/**
 * Ham ortak sırdan (rawSecret) 16 baytlık AES-128 anahtarı türetir (HKDF-SHA256, RFC 5869).
 *
 *   IKM  = rawSecret
 *   Salt = UTF-8(clientId)
 *   Info = UTF-8("secure-chat-v1:" + method)
 *   L    = 16 bayt
 */
export async function deriveAesKey(
	rawSecret: Uint8Array,
	clientId: string,
	method: KeyExchangeMethod,
): Promise<Uint8Array> {
	const subtle = globalThis.crypto.subtle;
	const ikm = await subtle.importKey("raw", toBufferSource(rawSecret), "HKDF", false, ["deriveBits"]);
	const bits = await subtle.deriveBits(
		{
			name: "HKDF",
			hash: "SHA-256",
			salt: utf8(clientId),
			info: utf8(`${HKDF_INFO_PREFIX}${method}`),
		},
		ikm,
		AES_KEY_LENGTH_BYTES * 8,
	);
	return new Uint8Array(bits);
}
