import { z } from "zod";
import type { KeyExchangeMethod } from "./session.ts";

export const canonicalCertificateSchema = z.object({
  version: z.literal(1),
  subjectId: z.string().min(1),
  role: z.enum(["server", "client"]),
  publicKeyBase64: z.string().min(1),
  issuedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
  issuer: z.string().min(1),
  signatureBase64: z.string().min(1),
});
export const CanonicalCertificateSchema = canonicalCertificateSchema;
export type CanonicalCertificate = z.infer<typeof canonicalCertificateSchema>;

/** Builds canonical HKDF domain-separation `info` labels for encryption and MAC subkeys. */
export function buildHkdfInfo(
  purpose: "enc" | "mac",
  method: KeyExchangeMethod,
  sessionId: string,
): string {
  return `kripto-v1:${purpose}:${method}:${sessionId}`;
}
