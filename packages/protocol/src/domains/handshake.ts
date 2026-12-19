import { z } from "zod";
import {
  nonce32Base64Schema,
  signature64Base64Schema,
} from "./primitives.ts";
import { canonicalCertificateSchema } from "./security.ts";
import { KEY_EXCHANGE_METHODS } from "./session.ts";

export const handshakeServerKeyPayloadSchema = z.object({
  method: z.enum(["RSA-2048", "KYBER-768"]),
  clientNonce: nonce32Base64Schema,
});
export type HandshakeServerKeyPayload = z.infer<
  typeof handshakeServerKeyPayloadSchema
>;
export const kxInitSchema = handshakeServerKeyPayloadSchema;

export const handshakeCompletePayloadSchema = z.object({
  method: z.enum(KEY_EXCHANGE_METHODS),
  clientPayload: z.string().min(1), // Base64
  clientNonce: nonce32Base64Schema,
});
export type HandshakeCompletePayload = z.infer<
  typeof handshakeCompletePayloadSchema
>;
export const kxExchangeSchema = handshakeCompletePayloadSchema;

export const handshakeServerKeyResponseSchema = z.object({
  method: z.enum(["RSA-2048", "KYBER-768"]),
  serverPublicKey: z.string().min(1),
  keyGenMs: z.number().nonnegative(),
  serverNonce: nonce32Base64Schema,
  serverCert: canonicalCertificateSchema,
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
  serverNonce: nonce32Base64Schema,
  serverCert: canonicalCertificateSchema,
  transcriptSignature: signature64Base64Schema,
});
export type HandshakeCompleteResponse = z.infer<
  typeof handshakeCompleteResponseSchema
>;
