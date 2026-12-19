import { z } from "zod";
import {
  nonce12Base64Schema,
  publicKey65Base64Schema,
  seqSchema,
  signature64Base64Schema,
} from "./primitives.ts";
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

export const fileChunkPayloadSchema = z
  .object({
    transferId: z.string().min(1),
    roomId: z.string().min(1).nullable().optional(),
    chunkIndex: z.number().int().nonnegative(),
    nonce: nonce12Base64Schema.nullable(),
    seq: seqSchema.nullable().optional(),
    payload: z.string().min(1), // Base64 (SECURE: CT || 16B tag, INSECURE: raw chunk)
  })
  .superRefine((data, ctx) => {
    if (data.nonce !== null && (data.seq === null || data.seq === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["seq"],
        message: "Şifreli dosya diliminde seq zorunludur.",
      });
    }
    if (data.nonce === null && data.seq !== null && data.seq !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["seq"],
        message: "Şifresiz dosya diliminde seq null veya tanımsız olmalıdır.",
      });
    }
  });
export type FileChunkPayload = z.infer<typeof fileChunkPayloadSchema>;
export const fileChunkSchema = fileChunkPayloadSchema;

export const fileEndPayloadSchema = z.object({
  transferId: z.string().min(1),
  roomId: z.string().min(1).nullable().optional(),
  senderPublicKeyBase64: publicKey65Base64Schema,
  authorSignatureBase64: signature64Base64Schema,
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
