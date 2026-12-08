export { CRYPTO_TEST_VECTORS } from "./test-vectors.ts";

export const AES_KEY_LENGTH_BYTES = 16;
export const AES_BLOCK_SIZE_BYTES = 16;
export const AES_IV_LENGTH_BYTES = 16;

export interface CipherResult {
	ciphertext: Uint8Array;
	iv: Uint8Array;
}

// Aşama 1–2 (Rol 2):
// - HKDF-SHA256 anahtar türetme
// - RSA-2048, DH-2048, ECDH (P-256), ML-KEM-768 (Kyber) sağlayıcıları
// - Kütüphanesiz Manuel AES-128-CBC + PKCS#7 ve hazır AES sarmalayıcısı
export * from "./symmetric/kdf.ts";
export * from "./symmetric/aes-cbc.ts";
export * from "./key-exchange/ecdh.ts";
export * from "./key-exchange/dh2048.ts";