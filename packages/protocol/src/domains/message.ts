import { z } from "zod";
import {
  AES_ENGINES,
  type AesEngine,
  SECURITY_MODES,
  type SecurityMode,
} from "./session.ts";

export const messageSendPayloadSchema = z.object({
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

export interface ChatHistoryWireMessage {
  id: string;
  roomId: string;
  from: string;
  fromName: string;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  iv?: string | null;
  payload?: string;
  text?: string;
  timestamp: number;
  status: "sent";
}

export interface ChatHistoryWireTransfer {
  transferId: string;
  roomId: string;
  from: string;
  fromName: string;
  fileName: string;
  mimeType: string;
  description?: string;
  sizeBytes: number;
  totalChunks: number;
  sha256: string;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  timestamp: number;
}
