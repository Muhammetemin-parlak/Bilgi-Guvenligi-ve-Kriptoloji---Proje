import { z } from "zod";

export const utf8Encoder = new TextEncoder();

export function assertNonNegativeSafeInteger(
  value: number,
  fieldName: string,
): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `${fieldName} negatif olmayan güvenli bir tam sayı olmalıdır.`,
    );
  }
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const BASE64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(i)] = i;
}

/**
 * Decodes standard padded Base64 strictly without relying on Buffer or atob.
 * Returns null if the string has invalid characters, wrong padding, or nonzero trailing padding bits.
 */
export function decodeBase64Strict(value: string): Uint8Array | null {
  if (value.length === 0 || value.length % 4 !== 0) {
    return null;
  }

  let padding = 0;
  if (value.endsWith("==")) {
    padding = 2;
  } else if (value.endsWith("=")) {
    padding = 1;
  }

  const outputLength = (value.length / 4) * 3 - padding;
  const output = new Uint8Array(outputLength);
  let outOffset = 0;

  for (let i = 0; i < value.length; i += 4) {
    const isLastBlock = i + 4 === value.length;
    const c0 = value.charCodeAt(i);
    const c1 = value.charCodeAt(i + 1);
    const c2 = value.charCodeAt(i + 2);
    const c3 = value.charCodeAt(i + 3);

    const v0 = c0 < 128 ? BASE64_LOOKUP[c0] : -1;
    const v1 = c1 < 128 ? BASE64_LOOKUP[c1] : -1;
    if (v0 < 0 || v1 < 0) {
      return null;
    }

    const pad2 = isLastBlock && padding === 2 && c2 === 61 && c3 === 61;
    const pad1 = isLastBlock && padding === 1 && c3 === 61;

    if (pad2) {
      if ((v1 & 0x0f) !== 0) {
        return null;
      }
      output[outOffset++] = (v0 << 2) | (v1 >> 4);
      continue;
    }

    const v2 = c2 < 128 ? BASE64_LOOKUP[c2] : -1;
    if (v2 < 0) {
      return null;
    }

    if (pad1) {
      if ((v2 & 0x03) !== 0) {
        return null;
      }
      output[outOffset++] = (v0 << 2) | (v1 >> 4);
      output[outOffset++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
      continue;
    }

    const v3 = c3 < 128 ? BASE64_LOOKUP[c3] : -1;
    if (v3 < 0) {
      return null;
    }

    output[outOffset++] = (v0 << 2) | (v1 >> 4);
    output[outOffset++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    output[outOffset++] = ((v2 & 0x03) << 6) | v3;
  }

  return output;
}

export const seqSchema = z
  .number()
  .int("Sıra numarası (seq) tam sayı olmalıdır.")
  .nonnegative("Sıra numarası (seq) negatif olamaz.")
  .refine(Number.isSafeInteger, "Sıra numarası (seq) güvenli tam sayı aralığında olmalıdır.");

export const nonce12Base64Schema = z
  .string()
  .regex(/^[A-Za-z0-9+/]{16}$/, "12 baytlık geçerli Base64 nonce olmalıdır.")
  .refine(
    (value) => decodeBase64Strict(value)?.byteLength === 12,
    "12 baytlık geçerli Base64 nonce olmalıdır.",
  );

export const nonce32Base64Schema = z
  .string()
  .regex(/^[A-Za-z0-9+/]{43}=$/, "32 baytlık geçerli Base64 nonce olmalıdır.")
  .refine(
    (value) => decodeBase64Strict(value)?.byteLength === 32,
    "32 baytlık geçerli Base64 nonce olmalıdır.",
  );

export const signature64Base64Schema = z
  .string()
  .regex(/^[A-Za-z0-9+/]{86}==$/, "64 baytlık geçerli Base64 imza olmalıdır.")
  .refine(
    (value) => decodeBase64Strict(value)?.byteLength === 64,
    "64 baytlık geçerli Base64 imza olmalıdır.",
  );

export const publicKey65Base64Schema = z
  .string()
  .regex(
    /^[A-Za-z0-9+/]{87}=$/,
    "65 baytlık sıkıştırılmamış P-256 Base64 açık anahtar olmalıdır.",
  )
  .refine((value) => {
    const bytes = decodeBase64Strict(value);
    return bytes !== null && bytes.byteLength === 65 && bytes[0] === 0x04;
  }, "65 baytlık sıkıştırılmamış (0x04 ile başlayan) P-256 açık anahtar olmalıdır.");
