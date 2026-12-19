import { z } from "zod";
import { canonicalCertificateSchema } from "./security.ts";
import { KEY_EXCHANGE_METHODS } from "./session.ts";

export const handshakeServerKeyPayloadSchema = z.object({
  method: z.enum(["RSA-2048", "KYBER-768"]),
  clientNonce: z.string().min(1).optional(),
});
export type HandshakeServerKeyPayload = z.infer<
  typeof handshakeServerKeyPayloadSchema
>;
export const kxInitSchema = handshakeServerKeyPayloadSchema;

export const handshakeCompletePayloadSchema = z.object({
  method: z.enum(KEY_EXCHANGE_METHODS),
  clientPayload: z.string().min(1), // Base64
  clientNonce: z.string().min(1).optional(),
});
export type HandshakeCompletePayload = z.infer<
  typeof handshakeCompletePayloadSchema
>;
export const kxExchangeSchema = handshakeCompletePayloadSchema;

export const handshakeServerKeyResponseSchema = z.object({
  method: z.enum(["RSA-2048", "KYBER-768"]),
  serverPublicKey: z.string().min(1),
  keyGenMs: z.number().nonnegative(),
  serverNonce: z.string().min(1).optional(),
  serverCert: canonicalCertificateSchema.optional(),
});
export type HandshakeServerKeyResponse = z.infer<
  typeof handshakeServerKeyResponseSchema
>;

export const handshakeCompleteResponseSchema = z.object({
  method: z.enum(KEY_EXCHANGE_METHODS),
  serverPayload: z.string().min(1).nullable(),
  keyGenMs: z.number().nonnegative(),
  exchangeMs: z.number().nonnegative(),
  packetBytes: z.number().int().nonnegative(),
  serverNonce: z.string().min(1).optional(),
  serverCert: canonicalCertificateSchema.optional(),
  transcriptSignature: z.string().min(1).optional(),
});
export type HandshakeCompleteResponse = z.infer<
  typeof handshakeCompleteResponseSchema
>;
