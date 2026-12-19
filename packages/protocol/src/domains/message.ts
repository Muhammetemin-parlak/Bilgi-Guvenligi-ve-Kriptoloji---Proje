import { z } from "zod";
import { nonce12Base64Schema, seqSchema } from "./primitives.ts";
import { AES_ENGINES, SECURITY_MODES } from "./session.ts";

export const messageSendPayloadSchema = z
  .object({
    messageId: z.string().min(1),
    roomId: z.string().min(1).nullable().optional(),
    to: z.string().min(1).nullable().optional(),
    mode: z.enum(SECURITY_MODES),
    aesEngine: z.enum(AES_ENGINES).optional(),
    nonce: nonce12Base64Schema.nullable(), // SECURE: Base64 (12 B), INSECURE: null
    seq: seqSchema.nullable().optional(), // SECURE: monotonic >= 0, INSECURE: null/undefined
    payload: z.string(), // SECURE: Base64(ciphertext || 16B tag), INSECURE: plaintext
    senderPublicKeyBase64: z.string().min(1).optional(),
    signature: z.string().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "SECURE") {
      if (data.nonce === null) {
        ctx.addIssue({
          code: "custom",
          path: ["nonce"],
          message: "SECURE modda nonce zorunludur.",
        });
      }
      if (data.seq === null || data.seq === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["seq"],
          message: "SECURE modda seq zorunludur.",
        });
      }
    }

    if (data.mode === "INSECURE") {
      if (data.nonce !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["nonce"],
          message: "INSECURE modda nonce null olmalıdır.",
        });
      }
      if (data.seq !== null && data.seq !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["seq"],
          message: "INSECURE modda seq null veya tanımsız olmalıdır.",
        });
      }
    }
  });
export type MessageSendPayload = z.infer<typeof messageSendPayloadSchema>;
export const msgSendSchema = messageSendPayloadSchema;

export const msgAckSchema = z.object({
  messageId: z.string().min(1),
  to: z.string().min(1).optional(),
});
export type MsgAckPayload = z.infer<typeof msgAckSchema>;
export const messageAckPayloadSchema = msgAckSchema;

export const chatHistoryPayloadSchema = z.object({
  roomId: z.string().min(1),
  limit: z.number().int().positive().max(200).optional(),
  beforeTimestamp: z.number().int().nonnegative().nullable().optional(),
  beforeId: z.string().min(1).nullable().optional(),
});
export type ChatHistoryPayload = z.infer<typeof chatHistoryPayloadSchema>;
export const messageHistoryPayloadSchema = chatHistoryPayloadSchema;

export const chatHistoryWireMessageSchema = z.object({
  id: z.string().min(1),
  roomId: z.string().min(1),
  from: z.string().min(1),
  fromName: z.string().min(1),
  mode: z.enum(SECURITY_MODES),
  aesEngine: z.enum(AES_ENGINES).optional(),
  nonce: nonce12Base64Schema.nullable().optional(),
  seq: seqSchema.nullable().optional(),
  payload: z.string().optional(),
  text: z.string().optional(),
  timestamp: z.number().int().nonnegative(),
  status: z.literal("sent"),
});
export type ChatHistoryWireMessage = z.infer<
  typeof chatHistoryWireMessageSchema
>;

export const chatHistoryWireTransferSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1),
  from: z.string().min(1),
  fromName: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  description: z.string().optional(),
  sizeBytes: z.number().int().nonnegative(),
  totalChunks: z.number().int().positive(),
  sha256: z.string().min(1),
  mode: z.enum(SECURITY_MODES),
  aesEngine: z.enum(AES_ENGINES).optional(),
  senderPublicKeyBase64: z.string().min(1).optional(),
  authorSignatureBase64: z.string().min(1).optional(),
  timestamp: z.number().int().nonnegative(),
});
export type ChatHistoryWireTransfer = z.infer<
  typeof chatHistoryWireTransferSchema
>;
