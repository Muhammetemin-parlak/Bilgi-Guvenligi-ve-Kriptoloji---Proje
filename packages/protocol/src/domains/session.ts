import { z } from "zod";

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

export const setModeSchema = z.object({
  mode: z.enum(SECURITY_MODES),
});
export type SetModePayload = z.infer<typeof setModeSchema>;

export const sessionProfilePayloadSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  avatarUrl: z.string().optional(),
  publicKeyBase64: z.string().min(1).optional(),
});
export type SessionProfilePayload = z.infer<typeof sessionProfilePayloadSchema>;

export const clientSummarySchema = z.object({
  clientId: z.string().min(1),
  name: z.string().min(1),
  avatarUrl: z.string().optional(),
  secure: z.boolean(),
  method: z.enum(KEY_EXCHANGE_METHODS).nullable(),
  publicKeyBase64: z.string().min(1).optional(),
});
export type ClientSummary = z.infer<typeof clientSummarySchema>;
