import { createHash } from "node:crypto";
import {
  CipherEngine,
  concatBytes,
  decodeBase64,
  deriveAesKey,
  encodeBase64,
  exportEcdsaP256PrivateKeyJwk,
  generateDeviceIdentity,
  generateEcdsaP256KeyPair,
  HANDSHAKE_NONCE_LENGTH_BYTES,
  randomBytes,
  signCanonicalCertificate,
  signFileAuthorship,
  type EcdsaP256PrivateKeyJwk,
} from "@kripto/crypto";
import {
  buildFileAuthorshipSigningBytes,
  buildHkdfInfo,
} from "@kripto/protocol";
import type {
  FileAuthorshipSigningInput,
  KeyExchangeMethod,
} from "@kripto/protocol";
import { ServerIdentity } from "../core/server-identity.ts";
import { ServerLogger } from "../core/server-logger.ts";

export interface TestDeviceIdentity {
  publicKeyBase64: string;
  signFile: (input: FileAuthorshipSigningInput) => Promise<string>;
}

export interface TestServerCaBundle {
  rootCaPublicKeyBase64: string;
  serverIdentity: ServerIdentity;
  serverPrivateKeyJwk: EcdsaP256PrivateKeyJwk;
}

/** Silent ServerLogger subclass for tests that want clean stdout. */
export class QuietLogger extends ServerLogger {
  override logConnection(): void {}
  override logHandshake(): void {}
  override logRelayTraffic(): void {}
  override logFileSaved(): void {}
  override logError(): void {}
}

/** Computes lowercase hex SHA-256 digest of raw bytes. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Creates a LIBRARY AES-128-GCM CipherEngine instance for tests. */
export function createTestCipher(): CipherEngine {
  return new CipherEngine("LIBRARY");
}

/** Generates an ephemeral Root CA + signed server certificate and returns a validated ServerIdentity. */
export async function createTestServerIdentity(
  options: { subjectId?: string; issuedAt?: number; expiresAt?: number } = {},
): Promise<TestServerCaBundle> {
  const caPair = await generateEcdsaP256KeyPair({ extractablePrivateKey: true });
  const serverPair = await generateEcdsaP256KeyPair({
    extractablePrivateKey: true,
  });
  const serverPrivateKeyJwk = await exportEcdsaP256PrivateKeyJwk(
    serverPair.privateKey,
  );

  const now = Date.now();
  const cert = await signCanonicalCertificate(caPair.privateKey, {
    version: 1,
    subjectId: options.subjectId ?? "kripto-test-server",
    role: "server",
    publicKeyBase64: serverPair.publicKeyBase64,
    issuedAt: options.issuedAt ?? now - 60_000,
    expiresAt: options.expiresAt ?? now + 24 * 60 * 60 * 1000,
    issuer: "Kripto Dev Root CA",
  });

  const serverIdentity = await ServerIdentity.fromKeyPair(
    cert,
    serverPair.privateKey,
  );
  return {
    rootCaPublicKeyBase64: caPair.publicKeyBase64,
    serverIdentity,
    serverPrivateKeyJwk,
  };
}

/** Generates an ephemeral ECDSA P-256 client device identity capable of signing file transfers. */
export async function createTestDeviceIdentity(): Promise<TestDeviceIdentity> {
  const identity = await generateDeviceIdentity();
  return {
    publicKeyBase64: identity.publicKeyBase64,
    signFile: (input: FileAuthorshipSigningInput) =>
      signFileAuthorship(
        identity.privateKey,
        buildFileAuthorshipSigningBytes(input),
      ),
  };
}

/** Generates a 32-byte Base64 handshake nonce. */
export function makeHandshakeNonce(): string {
  return encodeBase64(randomBytes(HANDSHAKE_NONCE_LENGTH_BYTES));
}

/** Derives a 16-byte AES-128-GCM session key using raw 64-byte nonce-salted HKDF-SHA256. */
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
    clientNonce.byteLength !== HANDSHAKE_NONCE_LENGTH_BYTES ||
    serverNonce.byteLength !== HANDSHAKE_NONCE_LENGTH_BYTES
  ) {
    throw new Error("Test handshake nonces must be 32-byte Base64.");
  }
  return deriveAesKey(
    rawSecret,
    concatBytes(clientNonce, serverNonce),
    buildHkdfInfo(method, clientId),
  );
}
