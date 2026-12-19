import {
  bytesToHex,
  decodeBase64 as decodeBase64Strict,
  encodeBase64,
} from "@kripto/crypto";

/** Strict RFC 4648 Base64 decoder that returns null on invalid input. */
export function decodeBase64(value: string): Uint8Array | null {
  try {
    return decodeBase64Strict(value);
  } catch {
    return null;
  }
}

export { encodeBase64, bytesToHex as toHex };
