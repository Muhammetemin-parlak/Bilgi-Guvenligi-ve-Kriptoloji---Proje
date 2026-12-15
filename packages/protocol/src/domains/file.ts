import { z } from "zod";
import { AES_ENGINES, SECURITY_MODES } from "./session.ts";

export const fileStartPayloadSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1).nullable().optional(),
  to: z.string().min(1).nullable().optional(),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  description: z.string().optional(),
  sizeBytes: z.number().int().positive(),
  totalChunks: z.number().int().positive(),
  sha256: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/, "Geçerli 64 karakter hex SHA-256 olmalı"),
  mode: z.enum(SECURITY_MODES),
  aesEngine: z.enum(AES_ENGINES).optional(),
});
export type FileStartPayload = z.infer<typeof fileStartPayloadSchema>;
export const fileStartSchema = fileStartPayloadSchema;

export const fileChunkPayloadSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1).nullable().optional(),
  chunkIndex: z.number().int().nonnegative(),
  iv: z.string().min(1).nullable(),
  payload: z.string().min(1), // Base64
  mac: z.string().min(1).optional(),
});
export type FileChunkPayload = z.infer<typeof fileChunkPayloadSchema>;
export const fileChunkSchema = fileChunkPayloadSchema;

export const fileEndPayloadSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1).nullable().optional(),
  senderPublicKeyBase64: z.string().min(1).optional(),
  authorSignatureBase64: z.string().min(1).optional(),
});
export type FileEndPayload = z.infer<typeof fileEndPayloadSchema>;
export const fileEndSchema = fileEndPayloadSchema;

export const fileDownloadPayloadSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1).nullable().optional(),
});
export type FileDownloadPayload = z.infer<typeof fileDownloadPayloadSchema>;
export const fileDownloadSchema = fileDownloadPayloadSchema;

export const fileCancelPayloadSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1).nullable().optional(),
});
export type FileCancelPayload = z.infer<typeof fileCancelPayloadSchema>;
export const fileCancelSchema = fileCancelPayloadSchema;
