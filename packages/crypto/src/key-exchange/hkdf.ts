import { getSubtleCrypto, toBufferSource, utf8 } from "../common/bytes.ts";
import {
	AES_KEY_LENGTH_BYTES,
	HANDSHAKE_NONCE_LENGTH_BYTES,
} from "../common/constants.ts";

const MAX_HKDF_SHA256_BYTES = 255 * 32;

/** Oturum anahtarının tuzu: clientNonce (32 B) || serverNonce (32 B) = 64 bayt. */
export const SESSION_KEY_SALT_LENGTH_BYTES = HANDSHAKE_NONCE_LENGTH_BYTES * 2;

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
	if (
		!Number.isInteger(lengthBytes) ||
		lengthBytes < 1 ||
		lengthBytes > MAX_HKDF_SHA256_BYTES
	) {
		throw new RangeError(
			`HKDF çıktı uzunluğu 1..${MAX_HKDF_SHA256_BYTES} bayt arasında tam sayı olmalı (gelen: ${lengthBytes})`,
		);
	}
	const subtle = getSubtleCrypto();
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
 * Ham ortak sırdan (rawSecret) 16 baytlık AES-128-GCM oturum anahtarı türetir (HKDF-SHA256, RFC 5869).
 *
 *   IKM  = rawSecret
 *   Salt = clientNonce (32 B) || serverNonce (32 B)      -- ham bayt, 64 bayt
 *   Info = protokolün buildHkdfInfo(method, clientId) çıktısı,
 *          örn. "kripto-v1:enc:ECDH:client-1"            -- yöntem ve oturumu etikete bağlar
 *   L    = 16 bayt
 *
 * Tuz her oturumda iki tarafın da KATKI yaptığı taze rastgele değerdir; böylece aynı ortak sır
 * (örn. sabit bir RSA/DH değeri) farklı oturumlarda farklı anahtar verir ve tek taraf anahtarı
 * tek başına belirleyemez. Eski "secure-chat-v1:" öneki ve clientId tuzu kaldırıldı.
 */
export async function deriveAesKey(
	rawSecret: Uint8Array,
	salt: Uint8Array,
	info: string | Uint8Array,
): Promise<Uint8Array> {
	if (!(salt instanceof Uint8Array) || salt.length !== SESSION_KEY_SALT_LENGTH_BYTES) {
		throw new RangeError(
			`HKDF tuzu clientNonce||serverNonce olmalı: tam ${SESSION_KEY_SALT_LENGTH_BYTES} ham bayt`,
		);
	}
	if (info.length === 0) {
		throw new RangeError("HKDF info alanı boş olamaz (alan ayrımı için gereklidir)");
	}
	return deriveHkdfBytes(rawSecret, salt, info, AES_KEY_LENGTH_BYTES);
}
