import { z } from "zod";
import type { KeyExchangeMethod } from "./session.ts";

const utf8Encoder = new TextEncoder();

export const CERTIFICATE_SIGNING_DOMAIN = "kripto-cert-v1" as const;
export const HANDSHAKE_TRANSCRIPT_DOMAIN = "kripto-handshake-v1" as const;
export const HANDSHAKE_TRANSCRIPT_VERSION = 1 as const;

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

export type CertificateSigningInput = Omit<
  CanonicalCertificate,
  "signatureBase64"
>;

export interface HandshakeTranscriptInput {
  method: KeyExchangeMethod;
  clientId: string;
  /** 32-byte Base64 clientNonce sent in the handshake request. */
  clientNonce: string;
  /** 32-byte Base64 serverNonce returned in the handshake response. */
  serverNonce: string;
  /** 2-round: serverPublicKey from handshake.server-key; 1-round: serverPayload from handshake.complete. */
  serverPublicKeyBase64: string;
  /** Canonical Base64 clientPayload sent in handshake.complete. */
  clientPayloadBase64: string;
  /** serverCert.signatureBase64 binding the certificate to the transcript. */
  serverCertSignatureBase64: string;
}

/** Builds canonical HKDF domain-separation `info` label for AES-128-GCM session keys. */
export function buildHkdfInfo(
  method: KeyExchangeMethod,
  sessionId: string,
): string {
  return `kripto-v1:enc:${method}:${sessionId}`;
}

export function buildCertificateSigningString(
  input: CertificateSigningInput,
): string {
  return JSON.stringify([
    CERTIFICATE_SIGNING_DOMAIN,
    input.version,
    input.subjectId,
    input.role,
    input.publicKeyBase64,
    input.issuedAt,
    input.expiresAt,
    input.issuer,
  ]);
}

export function buildCertificateSigningBytes(
  input: CertificateSigningInput,
): Uint8Array {
  return utf8Encoder.encode(buildCertificateSigningString(input));
}

export function buildHandshakeTranscriptString(
  input: HandshakeTranscriptInput,
): string {
  return JSON.stringify([
    HANDSHAKE_TRANSCRIPT_DOMAIN,
    HANDSHAKE_TRANSCRIPT_VERSION,
    input.method,
    input.clientId,
    input.clientNonce,
    input.serverNonce,
    input.serverPublicKeyBase64,
    input.clientPayloadBase64,
    input.serverCertSignatureBase64,
  ]);
}

export function buildHandshakeTranscriptBytes(
  input: HandshakeTranscriptInput,
): Uint8Array {
  return utf8Encoder.encode(buildHandshakeTranscriptString(input));
}
