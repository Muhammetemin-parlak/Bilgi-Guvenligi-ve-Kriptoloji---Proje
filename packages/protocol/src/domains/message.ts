import { z } from "zod";
import { AES_ENGINES, SECURITY_MODES } from "./session.ts";

export const messageSendPayloadSchema = z
  .object({
    messageId: z.string().min(1),
    roomId: z.string().min(1).nullable().optional(),
    to: z.string().min(1).nullable().optional(),
    mode: z.enum(SECURITY_MODES),
    aesEngine: z.enum(AES_ENGINES).optional(),
    iv: z.string().min(1).nullable(), // SECURE: Base64 (16 B), INSECURE: null
    payload: z.string(), // SECURE: Base64 ciphertext, INSECURE: plaintext
    mac: z.string().min(1).optional(),
    senderPublicKeyBase64: z.string().min(1).optional(),
    signature: z.string().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "SECURE" && data.iv === null) {
      ctx.addIssue({
        code: "custom",
        path: ["iv"],
        message: "SECURE modda IV zorunludur.",
      });
    }
    if (data.mode === "INSECURE" && data.iv !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["iv"],
        message: "INSECURE modda IV null olmalıdır.",
      });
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
  iv: z.string().nullable().optional(),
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
  timestamp: z.number().int().nonnegative(),
});
export type ChatHistoryWireTransfer = z.infer<
  typeof chatHistoryWireTransferSchema
>;
