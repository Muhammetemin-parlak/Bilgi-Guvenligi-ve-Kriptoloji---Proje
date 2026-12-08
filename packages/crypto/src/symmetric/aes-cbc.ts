import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const AES_128_BLOCK_BYTES = 16;
export const AES_128_KEY_BYTES = 16;

export interface AesCbcEncryptedPayload {
  ivHex: string;
  ciphertextBase64: string;
}

function assertValidKey(key: Uint8Array): void {
  if (key.byteLength !== AES_128_KEY_BYTES) {
    throw new Error(`AES-128 anahtarı tam 16 bayt olmalıdır (gelen: ${key.byteLength}).`);
  }
}

function assertValidIv(iv: Uint8Array): void {
  if (iv.byteLength !== AES_128_BLOCK_BYTES) {
    throw new Error(`AES-CBC IV tam 16 bayt olmalıdır (gelen: ${iv.byteLength}).`);
  }
}

/**
 * Verilen düz veriyi (Uint8Array) 128-bit AES-CBC (PKCS#7 padding) ile şifreler.
 * IV verilmezse kriptografik rastgele 16 bayt üretir.
 */
export function encryptAes128Cbc(
  plaintext: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array = randomBytes(AES_128_BLOCK_BYTES)
): AesCbcEncryptedPayload {
  assertValidKey(key);
  assertValidIv(iv);

  const cipher = createCipheriv("aes-128-cbc", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    ivHex: Buffer.from(iv).toString("hex"),
    ciphertextBase64: encrypted.toString("base64"),
  };
}

/**
 * UTF-8 metni AES-128-CBC ile şifreler.
 */
export function encryptTextAes128Cbc(
  plainText: string,
  key: Uint8Array,
  iv?: Uint8Array
): AesCbcEncryptedPayload {
  return encryptAes128Cbc(Buffer.from(plainText, "utf8"), key, iv);
}

/**
 * Hex IV ve Base64 şifreli metni AES-128-CBC (PKCS#7) ile çözer.
 */
export function decryptAes128Cbc(
  payload: AesCbcEncryptedPayload,
  key: Uint8Array
): Uint8Array {
  assertValidKey(key);

  if (!/^[0-9a-fA-F]{32}$/.test(payload.ivHex)) {
    throw new Error("Geçersiz IV formatı: 32 karakter hex bekleniyor.");
  }

  const iv = Buffer.from(payload.ivHex, "hex");
  const ciphertext = Buffer.from(payload.ciphertextBase64, "base64");

  const decipher = createDecipheriv("aes-128-cbc", key, iv);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return new Uint8Array(decrypted);
}

/**
 * Şifreli yükü çözüp UTF-8 metin olarak döner.
 */
export function decryptTextAes128Cbc(
  payload: AesCbcEncryptedPayload,
  key: Uint8Array
): string {
  const bytes = decryptAes128Cbc(payload, key);
  return Buffer.from(bytes).toString("utf8");
}