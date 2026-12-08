import { hkdfSync } from "node:crypto";

const HKDF_INFO = Buffer.from("kripto-aes-128-cbc-v1", "utf8");
const AES_128_KEY_BYTES = 16;

/**
 * Ortak sırdan (sharedSecret) HKDF-SHA256 kullanarak 16 baytlık (128-bit) AES anahtarı türetir.
 */
export function deriveAes128Key(
  sharedSecret: Uint8Array,
  salt?: Uint8Array,
  info: Uint8Array = HKDF_INFO
): Uint8Array {
  if (sharedSecret.byteLength === 0) {
    throw new Error("Ortak sır (sharedSecret) boş olamaz.");
  }

  const effectiveSalt = salt ?? new Uint8Array(32);
  const derived = hkdfSync("sha256", sharedSecret, effectiveSalt, info, AES_128_KEY_BYTES);
  return new Uint8Array(derived);
}