import type { webcrypto } from "node:crypto";
import {
  AES_KEY_LENGTH_BYTES,
  deriveHkdfBytes,
  randomBytes,
} from "@kripto/crypto";
import {
  buildCertificateSigningBytes,
  buildFileAuthorshipSigningBytes,
  buildHkdfInfo,
} from "@kripto/protocol";
import type {
  CanonicalCertificate,
  FileAuthorshipSigningInput,
  KeyExchangeMethod,
} from "@kripto/protocol";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import {
  concatBytes,
  exportP256PublicKeyBase64,
  signP256,
} from "../core/ecdsa.ts";
import { ServerIdentity } from "../core/server-identity.ts";

type CryptoKey = webcrypto.CryptoKey;
type JsonWebKey = webcrypto.JsonWebKey;

export interface TestDeviceIdentity {
  publicKeyBase64: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  signFile: (input: FileAuthorshipSigningInput) => Promise<string>;
}

export interface TestServerCaBundle {
  rootCaPublicKeyBase64: string;
  serverIdentity: ServerIdentity;
  serverPrivateKeyJwk: JsonWebKey;
}

/** Generates an ephemeral Root CA + signed server certificate and returns a validated ServerIdentity. */
export async function createTestServerIdentity(
  options: { subjectId?: string; issuedAt?: number; expiresAt?: number } = {},
): Promise<TestServerCaBundle> {
  const subtle = globalThis.crypto.subtle;
  const caPair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const serverPair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );

  const rootCaPublicKeyBase64 = await exportP256PublicKeyBase64(caPair.publicKey);
  const serverPublicKeyBase64 = await exportP256PublicKeyBase64(
    serverPair.publicKey,
  );
  const serverPrivateKeyJwk = (await subtle.exportKey(
    "jwk",
    serverPair.privateKey,
  )) as JsonWebKey;

  const now = Date.now();
  const body = {
    version: 1 as const,
    subjectId: options.subjectId ?? "kripto-test-server",
    role: "server" as const,
    publicKeyBase64: serverPublicKeyBase64,
    issuedAt: options.issuedAt ?? now - 60_000,
    expiresAt: options.expiresAt ?? now + 24 * 60 * 60 * 1000,
    issuer: "Kripto Dev Root CA",
  };
  const certSig = await signP256(
    caPair.privateKey,
    buildCertificateSigningBytes(body),
  );
  const cert: CanonicalCertificate = {
    ...body,
    signatureBase64: encodeBase64(certSig),
  };

  const serverIdentity = await ServerIdentity.fromKeyPair(
    cert,
    serverPair.privateKey,
  );
  return { rootCaPublicKeyBase64, serverIdentity, serverPrivateKeyJwk };
}

/** Generates an ephemeral ECDSA P-256 client device identity capable of signing file transfers. */
export async function createTestDeviceIdentity(): Promise<TestDeviceIdentity> {
  const pair = await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const publicKeyBase64 = await exportP256PublicKeyBase64(pair.publicKey);
  return {
    publicKeyBase64,
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
    signFile: async (input: FileAuthorshipSigningInput) => {
      const sig = await signP256(
        pair.privateKey,
        buildFileAuthorshipSigningBytes(input),
      );
      return encodeBase64(sig);
    },
  };
}

/** Generates a 32-byte Base64 handshake nonce. */
export function makeHandshakeNonce(): string {
  return encodeBase64(randomBytes(32));
}

/** Derives a 16-byte AES-128-GCM session key using Phase 2 raw 64-byte nonce salt HKDF-SHA256. */
export async function deriveTestSessionKey(
  rawSecret: Uint8Array,
  clientId: string,
  method: KeyExchangeMethod,
  clientNonceBase64: string,
  serverNonceBase64: string,
): Promise<Uint8Array> {
  const clientNonce = decodeBase64(clientNonceBase64);
  const serverNonce = decodeBase64(serverNonceBase64);
  if (
    !clientNonce ||
    clientNonce.byteLength !== 32 ||
    !serverNonce ||
    serverNonce.byteLength !== 32
  ) {
    throw new Error("Test handshake nonces must be 32-byte Base64.");
  }
  return deriveHkdfBytes(
    rawSecret,
    concatBytes(clientNonce, serverNonce),
    buildHkdfInfo(method, clientId),
    AES_KEY_LENGTH_BYTES,
  );
}
