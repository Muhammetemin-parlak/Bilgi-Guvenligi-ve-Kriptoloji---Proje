import { z } from "zod";

export const PROTOCOL_VERSION = 1 as const;

export const FILE_CHUNK_SIZE_BYTES = 65_536; // 64 KiB
export const MAX_FRAME_BYTES = 1_048_576; // 1 MiB (docs/protocol.md)

export const SECURITY_MODES = ["INSECURE", "SECURE"] as const;
export type SecurityMode = (typeof SECURITY_MODES)[number];

export const KEY_EXCHANGE_METHODS = [
  "RSA-2048",
  "DH-2048",
  "ECDH",
  "KYBER-768",
] as const;
export type KeyExchangeMethod = (typeof KEY_EXCHANGE_METHODS)[number];

export const AES_ENGINES = ["MANUAL", "LIBRARY"] as const;
export type AesEngine = (typeof AES_ENGINES)[number];

export const ERROR_CODES = [
  "BAD_FRAME",
  "UNKNOWN_TYPE",
  "INVALID_PAYLOAD",
  "HANDSHAKE_REQUIRED",
  "MODE_MISMATCH",
  "DECRYPT_FAILED",
  "TARGET_NOT_FOUND",
  "FILE_HASH_MISMATCH",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ReqEnvelope<TData = unknown> {
  v: typeof PROTOCOL_VERSION;
  kind: "req";
  id: string;
  type: string;
  ts: number;
  data: TData;
}

export interface ResSuccessEnvelope<TData = unknown> {
  v: typeof PROTOCOL_VERSION;
  kind: "res";
  re: string;
  ok: true;
  data: TData;
}

export interface ResErrorEnvelope {
  v: typeof PROTOCOL_VERSION;
  kind: "res";
  re: string;
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
  };
}

export type ResEnvelope<TData = unknown> =
  | ResSuccessEnvelope<TData>
  | ResErrorEnvelope;

export interface PushEnvelope<TData = unknown> {
  v: typeof PROTOCOL_VERSION;
  kind: "push";
  type: string;
  ts: number;
  data: TData;
}

export type Envelope = ReqEnvelope | ResEnvelope | PushEnvelope;

// ============================================================================
// ZOD ŞEMALARI (docs/protocol.md v1 + Sınıf Diyagramı PayloadSchemas)
// ============================================================================

export const reqEnvelopeSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("req"),
  id: z.string().min(1),
  type: z.string().min(1),
  ts: z.number().int().nonnegative(),
  data: z.unknown(),
});

// 4.1. Güvenlik Modu Seçimi
export const setModeSchema = z.object({
  mode: z.enum(SECURITY_MODES),
});
export type SetModePayload = z.infer<typeof setModeSchema>;

// 4.2. Anahtar Değişimi (El Sıkışma)
export const handshakeServerKeyPayloadSchema = z.object({
  method: z.enum(["RSA-2048", "KYBER-768"]),
});
export type HandshakeServerKeyPayload = z.infer<typeof handshakeServerKeyPayloadSchema>;
export const kxInitSchema = handshakeServerKeyPayloadSchema;

export const handshakeCompletePayloadSchema = z.object({
  method: z.enum(KEY_EXCHANGE_METHODS),
  clientPayload: z.string().min(1), // Base64
});
export type HandshakeCompletePayload = z.infer<typeof handshakeCompletePayloadSchema>;
export const kxExchangeSchema = handshakeCompletePayloadSchema;

// 4.3. Metin Mesajlaşma ve İletim Onayı (ACK)
export const messageSendPayloadSchema = z.object({
  messageId: z.string().min(1),
  to: z.string().min(1).nullable().optional(),
  mode: z.enum(SECURITY_MODES),
  iv: z.string().min(1).nullable(), // SECURE modda Base64 (16B), INSECURE modda null
  payload: z.string(), // SECURE: Base64 ciphertext, INSECURE: düz metin
});
export type MessageSendPayload = z.infer<typeof messageSendPayloadSchema>;
export const msgSendSchema = messageSendPayloadSchema;

export const msgAckSchema = z.object({
  messageId: z.string().min(1),
  to: z.string().min(1).optional(),
});
export type MsgAckPayload = z.infer<typeof msgAckSchema>;

// 4.4. Parçalı PDF / Dosya Transferi
export const fileStartPayloadSchema = z.object({
  transferId: z.string().min(1),
  to: z.string().min(1).nullable().optional(),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  totalChunks: z.number().int().positive(),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/, "Geçerli 64 karakter hex SHA-256 olmalı"),
  mode: z.enum(SECURITY_MODES),
});
export type FileStartPayload = z.infer<typeof fileStartPayloadSchema>;
export const fileStartSchema = fileStartPayloadSchema;

export const fileChunkPayloadSchema = z.object({
  transferId: z.string().min(1),
  chunkIndex: z.number().int().nonnegative(),
  iv: z.string().min(1).nullable(),
  payload: z.string().min(1), // Base64
});
export type FileChunkPayload = z.infer<typeof fileChunkPayloadSchema>;
export const fileChunkSchema = fileChunkPayloadSchema;

export const fileEndPayloadSchema = z.object({
  transferId: z.string().min(1),
});
export type FileEndPayload = z.infer<typeof fileEndPayloadSchema>;
export const fileEndSchema = fileEndPayloadSchema;

export const fileDownloadPayloadSchema = z.object({
  transferId: z.string().min(1),
});
export type FileDownloadPayload = z.infer<typeof fileDownloadPayloadSchema>;
export const fileDownloadSchema = fileDownloadPayloadSchema;

// ============================================================================
// ENVELOPE YARDIMCI FONKSİYONLARI
// ============================================================================

export type ParseRequestResult =
  | { ok: true; envelope: ReqEnvelope }
  | { ok: false; code: ErrorCode; message: string };

export function parseRequest(raw: Buffer | string): ParseRequestResult {
  const rawBytes =
    typeof raw === "string" ? Buffer.byteLength(raw, "utf8") : raw.byteLength;

  if (rawBytes > MAX_FRAME_BYTES) {
    return {
      ok: false,
      code: "BAD_FRAME",
      message: `Çerçeve boyutu üst sınırı (${MAX_FRAME_BYTES} bayt) aşıldı.`,
    };
  }

  let parsedJson: unknown;
  try {
    const text = typeof raw === "string" ? raw : raw.toString("utf8");
    parsedJson = JSON.parse(text);
  } catch {
    return {
      ok: false,
      code: "BAD_FRAME",
      message: "Geçersiz JSON formatı.",
    };
  }

  const result = reqEnvelopeSchema.safeParse(parsedJson);
  if (!result.success) {
    return {
      ok: false,
      code: "BAD_FRAME",
      message: "Envelope v1 şeması doğrulanamadı.",
    };
  }

  return { ok: true, envelope: result.data as ReqEnvelope };
}

export function createResSuccess<TData>(
  re: string,
  data: TData
): ResSuccessEnvelope<TData> {
  return {
    v: PROTOCOL_VERSION,
    kind: "res",
    re,
    ok: true,
    data,
  };
}

export function createResError(
  re: string,
  code: ErrorCode,
  message: string
): ResErrorEnvelope {
  return {
    v: PROTOCOL_VERSION,
    kind: "res",
    re,
    ok: false,
    error: { code, message },
  };
}

export function createRes<TData = unknown>(
  re: string,
  ok: boolean,
  data?: TData,
  error?: { code: ErrorCode; message: string }
): ResEnvelope<TData> {
  if (ok) {
    return createResSuccess(re, (data ?? {}) as TData);
  }
  return createResError(
    re,
    error?.code ?? "BAD_FRAME",
    error?.message ?? "Bilinmeyen hata"
  );
}

export function createPush<TData>(
  type: string,
  data: TData
): PushEnvelope<TData> {
  return {
    v: PROTOCOL_VERSION,
    kind: "push",
    type,
    ts: Date.now(),
    data,
  };
}