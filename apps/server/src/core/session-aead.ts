import {
  AES_GCM_NONCE_LENGTH_BYTES,
  AES_GCM_TAG_LENGTH_BYTES,
  AesDecryptError,
  CipherEngine,
  encodeBase64,
} from "@kripto/crypto";
import { decodeBase64Strict } from "@kripto/protocol";
import type { Session } from "../store/session.ts";
import { RelayError } from "./errors.ts";

/** Minimal AES-128-GCM cipher contract satisfied directly by `@kripto/crypto`'s `CipherEngine`. */
export type ServerCipher = Pick<
  CipherEngine,
  "generateNonce" | "encrypt" | "decrypt"
>;

export function createDefaultServerCipher(): ServerCipher {
  return new CipherEngine("LIBRARY");
}

export interface DecryptFromSessionParams {
  session: Session;
  cipherEngine: ServerCipher;
  nonceBase64: string | null;
  seq: number | null | undefined;
  payloadBase64: string;
  aad: Uint8Array;
  /** Short Turkish noun used in error messages (e.g., "mesaj" or "dosya dilimi"). */
  frameLabel: string;
}

/**
 * Authenticates and decrypts an inbound SECURE frame bound to `session.aesKey`.
 * Enforces strict Base64, 12-byte nonce, >=16-byte GCM tag, exact monotonic `recvSeq`,
 * and per-key nonce uniqueness. Advances `recvSeq` and records the nonce only after GCM passes.
 */
export async function decryptFromSession(
  params: DecryptFromSessionParams,
): Promise<Uint8Array> {
  const { session, cipherEngine, nonceBase64, seq, payloadBase64, aad, frameLabel } =
    params;

  if (!session.hasValidKey() || session.aesKey === null) {
    throw new RelayError(
      "HANDSHAKE_REQUIRED",
      "SECURE modda önce anahtar değişimi tamamlanmalıdır.",
    );
  }

  const nonce = nonceBase64 === null ? null : decodeBase64Strict(nonceBase64);
  const cipher = decodeBase64Strict(payloadBase64);
  if (
    nonceBase64 === null ||
    nonce === null ||
    nonce.byteLength !== AES_GCM_NONCE_LENGTH_BYTES ||
    cipher === null ||
    cipher.byteLength < AES_GCM_TAG_LENGTH_BYTES
  ) {
    throw new RelayError(
      "INVALID_PAYLOAD",
      "nonce (12 bayt) ve payload (en az 16 bayt etiketli) geçerli Base64 olmalıdır.",
    );
  }

  if (
    seq === null ||
    seq === undefined ||
    !Number.isSafeInteger(seq) ||
    seq < 0
  ) {
    throw new RelayError(
      "INVALID_PAYLOAD",
      "SECURE modda negatif olmayan geçerli bir seq zorunludur.",
    );
  }

  if (seq !== session.recvSeq) {
    throw new RelayError(
      "DECRYPT_FAILED",
      `Beklenmeyen ${frameLabel} sıra numarası (beklenen: ${session.recvSeq}, gelen: ${seq}).`,
    );
  }

  if (session.seenRecvNonces.has(nonceBase64)) {
    throw new RelayError(
      "DECRYPT_FAILED",
      `Aynı oturum anahtarıyla daha önce kullanılan ${frameLabel} nonce'u tekrar gönderildi.`,
    );
  }

  try {
    const plain = await cipherEngine.decrypt(cipher, session.aesKey, nonce, aad);
    session.seenRecvNonces.add(nonceBase64);
    session.recvSeq += 1;
    return plain;
  } catch (error) {
    if (error instanceof AesDecryptError) {
      throw new RelayError(
        "DECRYPT_FAILED",
        `Gönderenin anahtarı veya AAD ile ${frameLabel} doğrulanamadı.`,
      );
    }
    throw error;
  }
}

export interface EncryptForSessionParams {
  session: Session;
  sessionKey: Uint8Array;
  cipherEngine: ServerCipher;
  plainBytes: Uint8Array;
  buildAad: (seq: number) => Uint8Array;
}

export interface EncryptedSessionFrame {
  nonceBase64: string;
  seq: number;
  cipherBytes: Uint8Array;
  payloadBase64: string;
}

/**
 * Encrypts an outbound SECURE frame inside `session.enqueueSend(...)` using a fresh 12-byte
 * nonce and `session.sendSeq`, advancing `session.sendSeq` only after encryption succeeds.
 */
export async function encryptForSession(
  params: EncryptForSessionParams,
): Promise<EncryptedSessionFrame> {
  const { session, sessionKey, cipherEngine, plainBytes, buildAad } = params;
  const outSeq = session.sendSeq;
  const nonceBytes = cipherEngine.generateNonce();
  const aad = buildAad(outSeq);
  const cipherBytes = await cipherEngine.encrypt(
    plainBytes,
    sessionKey,
    nonceBytes,
    aad,
  );
  session.sendSeq = outSeq + 1;
  return {
    nonceBase64: encodeBase64(nonceBytes),
    seq: outSeq,
    cipherBytes,
    payloadBase64: encodeBase64(cipherBytes),
  };
}
