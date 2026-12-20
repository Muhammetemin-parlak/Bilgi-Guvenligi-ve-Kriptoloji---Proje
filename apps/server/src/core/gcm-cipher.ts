import { AES_KEY_LENGTH_BYTES, randomBytes } from "@kripto/crypto";

export const AES_GCM_NONCE_LENGTH_BYTES = 12;
export const AES_GCM_TAG_LENGTH_BYTES = 16;

export class GcmDecryptError extends Error {
  constructor(message = "AES-128-GCM çözme veya kimlik doğrulama başarısız.") {
    super(message);
    this.name = "GcmDecryptError";
  }
}

/**
 * AEAD cipher contract used by the server relay/controllers.
 * Uses 16-byte AES-128 key, 12-byte nonce, canonical AAD, and 16-byte tag appended to ciphertext.
 */
export interface AeadCipher {
  generateNonce(): Uint8Array;
  encrypt(
    plain: Uint8Array,
    key: Uint8Array,
    nonce: Uint8Array,
    aad: Uint8Array,
  ): Promise<Uint8Array>;
  decrypt(
    cipherWithTag: Uint8Array,
    key: Uint8Array,
    nonce: Uint8Array,
    aad: Uint8Array,
  ): Promise<Uint8Array>;
}

function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

/**
 * WebCrypto-backed AES-128-GCM (`tagLength: 128`) implementation.
 * Byte-identical to the planned `@kripto/crypto` `LIBRARY` and `MANUAL` GCM engines.
 */
export class WebCryptoGcmCipher implements AeadCipher {
  public generateNonce(): Uint8Array {
    return randomBytes(AES_GCM_NONCE_LENGTH_BYTES);
  }

  public async encrypt(
    plain: Uint8Array,
    key: Uint8Array,
    nonce: Uint8Array,
    aad: Uint8Array,
  ): Promise<Uint8Array> {
    if (key.byteLength !== AES_KEY_LENGTH_BYTES) {
      throw new RangeError(
        `AES-128 anahtarı tam ${AES_KEY_LENGTH_BYTES} bayt olmalı (gelen: ${key.byteLength}).`,
      );
    }
    if (nonce.byteLength !== AES_GCM_NONCE_LENGTH_BYTES) {
      throw new RangeError(
        `AES-GCM nonce tam ${AES_GCM_NONCE_LENGTH_BYTES} bayt olmalı (gelen: ${nonce.byteLength}).`,
      );
    }

    const subtle = globalThis.crypto.subtle;
    const cryptoKey = await subtle.importKey(
      "raw",
      toBufferSource(key),
      { name: "AES-GCM" },
      false,
      ["encrypt"],
    );
    const cipherWithTag = await subtle.encrypt(
      {
        name: "AES-GCM",
        iv: toBufferSource(nonce),
        additionalData: toBufferSource(aad),
        tagLength: AES_GCM_TAG_LENGTH_BYTES * 8,
      },
      cryptoKey,
      toBufferSource(plain),
    );
    return new Uint8Array(cipherWithTag);
  }

  public async decrypt(
    cipherWithTag: Uint8Array,
    key: Uint8Array,
    nonce: Uint8Array,
    aad: Uint8Array,
  ): Promise<Uint8Array> {
    if (key.byteLength !== AES_KEY_LENGTH_BYTES) {
      throw new GcmDecryptError(
        `AES-128 anahtarı tam ${AES_KEY_LENGTH_BYTES} bayt olmalı (gelen: ${key.byteLength}).`,
      );
    }
    if (nonce.byteLength !== AES_GCM_NONCE_LENGTH_BYTES) {
      throw new GcmDecryptError(
        `AES-GCM nonce tam ${AES_GCM_NONCE_LENGTH_BYTES} bayt olmalı (gelen: ${nonce.byteLength}).`,
      );
    }
    if (cipherWithTag.byteLength < AES_GCM_TAG_LENGTH_BYTES) {
      throw new GcmDecryptError(
        `Şifreli veri en az ${AES_GCM_TAG_LENGTH_BYTES} bayt (GCM etiketi) olmalıdır.`,
      );
    }

    const subtle = globalThis.crypto.subtle;
    try {
      const cryptoKey = await subtle.importKey(
        "raw",
        toBufferSource(key),
        { name: "AES-GCM" },
        false,
        ["decrypt"],
      );
      const plain = await subtle.decrypt(
        {
          name: "AES-GCM",
          iv: toBufferSource(nonce),
          additionalData: toBufferSource(aad),
          tagLength: AES_GCM_TAG_LENGTH_BYTES * 8,
        },
        cryptoKey,
        toBufferSource(cipherWithTag),
      );
      return new Uint8Array(plain);
    } catch {
      throw new GcmDecryptError();
    }
  }
}
