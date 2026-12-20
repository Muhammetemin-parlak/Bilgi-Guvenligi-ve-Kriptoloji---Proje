import type { webcrypto } from "node:crypto";
import {
  publicKey65Base64Schema,
  signature64Base64Schema,
} from "@kripto/protocol";
import { decodeBase64, encodeBase64 } from "./base64.ts";

type CryptoKey = webcrypto.CryptoKey;
type JsonWebKey = webcrypto.JsonWebKey;

export const P256_PUBLIC_KEY_BYTES = 65;
export const P256_SIGNATURE_BYTES = 64;

function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

/** Concatenates two byte arrays into a freshly allocated Uint8Array. */
export function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

/** Imports a 65-byte uncompressed SEC1 ECDSA P-256 public key for signature verification. */
export async function importP256PublicKey(
  publicKeyBase64: string,
): Promise<CryptoKey> {
  if (!publicKey65Base64Schema.safeParse(publicKeyBase64).success) {
    throw new Error(
      "65 baytlık sıkıştırılmamış (0x04 ile başlayan) P-256 Base64 açık anahtar olmalıdır.",
    );
  }
  const raw = decodeBase64(publicKeyBase64);
  if (raw === null || raw.byteLength !== P256_PUBLIC_KEY_BYTES || raw[0] !== 0x04) {
    throw new Error("Açık anahtar geçerli Base64 SEC1 biçiminde değil.");
  }
  return globalThis.crypto.subtle.importKey(
    "raw",
    toBufferSource(raw),
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"],
  );
}

/** Returns true iff the value is a canonical 65-byte Base64 encoding of a valid P-256 curve point. */
export async function isValidP256PublicKeyBase64(
  publicKeyBase64: string,
): Promise<boolean> {
  try {
    await importP256PublicKey(publicKeyBase64);
    return true;
  } catch {
    return false;
  }
}

/** Exports a WebCrypto ECDSA P-256 public key as 65-byte uncompressed SEC1 Base64. */
export async function exportP256PublicKeyBase64(
  publicKey: CryptoKey,
): Promise<string> {
  const raw = new Uint8Array(
    await globalThis.crypto.subtle.exportKey("raw", publicKey),
  );
  if (raw.byteLength !== P256_PUBLIC_KEY_BYTES || raw[0] !== 0x04) {
    throw new Error("Dışa aktarılan anahtar 65 baytlık P-256 açık anahtar değil.");
  }
  return encodeBase64(raw);
}

/** Signs arbitrary bytes with an ECDSA P-256 private key, returning a 64-byte IEEE P1363 signature. */
export async function signP256(
  privateKey: CryptoKey,
  data: Uint8Array,
): Promise<Uint8Array> {
  const signature = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    toBufferSource(data),
  );
  const bytes = new Uint8Array(signature);
  if (bytes.byteLength !== P256_SIGNATURE_BYTES) {
    throw new Error(
      `Beklenmeyen ECDSA P-256 imza uzunluğu: ${bytes.byteLength} bayt.`,
    );
  }
  return bytes;
}

/** Verifies a 64-byte IEEE P1363 ECDSA P-256/SHA-256 signature against a 65-byte SEC1 public key. */
export async function verifyP256Signature(
  publicKeyBase64: string,
  signatureBase64: string,
  data: Uint8Array,
): Promise<boolean> {
  if (!signature64Base64Schema.safeParse(signatureBase64).success) {
    return false;
  }
  const sigBytes = decodeBase64(signatureBase64);
  if (sigBytes === null || sigBytes.byteLength !== P256_SIGNATURE_BYTES) {
    return false;
  }

  let cryptoKey: CryptoKey;
  try {
    cryptoKey = await importP256PublicKey(publicKeyBase64);
  } catch {
    return false;
  }

  try {
    return await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      cryptoKey,
      toBufferSource(sigBytes),
      toBufferSource(data),
    );
  } catch {
    return false;
  }
}

/** Extracts the 65-byte uncompressed SEC1 Base64 public key from an EC P-256 JWK containing `x` and `y`. */
export function p256PublicKeyBase64FromJwk(jwk: JsonWebKey): string {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) {
    throw new Error("JWK geçerli bir ECDSA P-256 anahtarı içermiyor.");
  }
  const x = Buffer.from(jwk.x, "base64url");
  const y = Buffer.from(jwk.y, "base64url");
  if (x.byteLength !== 32 || y.byteLength !== 32) {
    throw new Error("ECDSA P-256 JWK x/y koordinatları 32 bayt olmalıdır.");
  }
  const raw = new Uint8Array(P256_PUBLIC_KEY_BYTES);
  raw[0] = 0x04;
  raw.set(x, 1);
  raw.set(y, 33);
  return encodeBase64(raw);
}
