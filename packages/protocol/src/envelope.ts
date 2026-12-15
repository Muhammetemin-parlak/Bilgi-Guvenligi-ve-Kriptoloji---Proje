import { z } from "zod";

export const PROTOCOL_VERSION = 1 as const;

export const FILE_CHUNK_SIZE_BYTES = 65_536; // 64 KiB
export const MAX_FRAME_BYTES = 1_048_576; // 1 MiB (docs/protocol.md)

export const ERROR_CODES = [
  "BAD_FRAME",
  "UNKNOWN_TYPE",
  "INVALID_PAYLOAD",
  "HANDSHAKE_REQUIRED",
  "MODE_MISMATCH",
  "DECRYPT_FAILED",
  "TARGET_NOT_FOUND",
  "FILE_HASH_MISMATCH",
  "ROOM_NOT_FOUND",
  "INVALID_JOIN_CODE",
  "FORBIDDEN",
  "BANNED",
  "INVALID_CERT",
  "INVALID_SIGNATURE",
  "MAC_MISMATCH",
  "AUTH_REQUIRED",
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

export const reqEnvelopeSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("req"),
  id: z.string().min(1),
  type: z.string().min(1),
  ts: z.number().int().nonnegative(),
  data: z.unknown(),
});

export const resSuccessEnvelopeSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("res"),
  re: z.string().min(1),
  ok: z.literal(true),
  data: z.unknown(),
});

export const resErrorEnvelopeSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("res"),
  re: z.string(),
  ok: z.literal(false),
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
  }),
});

export const resEnvelopeSchema = z.union([
  resSuccessEnvelopeSchema,
  resErrorEnvelopeSchema,
]);

export const pushEnvelopeSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("push"),
  type: z.string().min(1),
  ts: z.number().int().nonnegative(),
  data: z.unknown(),
});

export const envelopeSchema = z.union([
  reqEnvelopeSchema,
  resEnvelopeSchema,
  pushEnvelopeSchema,
]);

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export type ParseRequestResult =
  | { ok: true; envelope: ReqEnvelope }
  | { ok: false; code: ErrorCode; message: string };

/**
 * Parses and validates an incoming Envelope v1 request frame using browser-safe
 * TextEncoder/TextDecoder APIs (works identically for strings, Uint8Array, and Node Buffer).
 */
export function parseRequest(raw: Uint8Array | string): ParseRequestResult {
  const rawBytes =
    typeof raw === "string"
      ? utf8Encoder.encode(raw).byteLength
      : raw.byteLength;

  if (rawBytes > MAX_FRAME_BYTES) {
    return {
      ok: false,
      code: "BAD_FRAME",
      message: `Çerçeve boyutu üst sınırı (${MAX_FRAME_BYTES} bayt) aşıldı.`,
    };
  }

  let parsedJson: unknown;
  try {
    const text = typeof raw === "string" ? raw : utf8Decoder.decode(raw);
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
  data: TData,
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
  message: string,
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
  error?: { code: ErrorCode; message: string },
): ResEnvelope<TData> {
  if (ok) {
    return createResSuccess(re, (data ?? {}) as TData);
  }
  return createResError(
    re,
    error?.code ?? "BAD_FRAME",
    error?.message ?? "Bilinmeyen hata",
  );
}

export function createPush<TData>(
  type: string,
  data: TData,
): PushEnvelope<TData> {
  return {
    v: PROTOCOL_VERSION,
    kind: "push",
    type,
    ts: Date.now(),
    data,
  };
}
