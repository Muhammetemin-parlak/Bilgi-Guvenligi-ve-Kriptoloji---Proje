import type { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildHandshakeTranscriptBytes,
  canonicalCertificateSchema,
  publicKey65Base64Schema,
  signature64Base64Schema,
} from "@kripto/protocol";
import type {
  CanonicalCertificate,
  HandshakeTranscriptInput,
} from "@kripto/protocol";
import { encodeBase64 } from "./base64.ts";
import {
  importP256PublicKey,
  p256PublicKeyBase64FromJwk,
  signP256,
  verifyP256Signature,
} from "./ecdsa.ts";

type CryptoKey = webcrypto.CryptoKey;
type JsonWebKey = webcrypto.JsonWebKey;

/**
 * Holds the server's public ECDSA P-256 certificate and non-exportable private signing key.
 * Loaded fail-fast at startup from separate public cert and local private JWK files.
 */
export class ServerIdentity {
  public readonly cert: CanonicalCertificate;
  private readonly privateKey: CryptoKey;

  constructor(cert: CanonicalCertificate, privateKey: CryptoKey) {
    this.cert = cert;
    this.privateKey = privateKey;
  }

  /** Signs raw bytes with the server's ECDSA P-256 key, returning a 64-byte IEEE P1363 signature. */
  public async signBytes(data: Uint8Array): Promise<Uint8Array> {
    return signP256(this.privateKey, data);
  }

  /** Signs the canonical handshake transcript and returns the 64-byte signature in Base64. */
  public async signTranscript(
    input: HandshakeTranscriptInput,
  ): Promise<string> {
    const transcriptBytes = buildHandshakeTranscriptBytes(input);
    const sig = await this.signBytes(transcriptBytes);
    return encodeBase64(sig);
  }

  /** Creates a validated ServerIdentity from an in-memory certificate and private key (for tests). */
  public static async fromKeyPair(
    cert: CanonicalCertificate,
    privateKey: CryptoKey,
    nowMs = Date.now(),
  ): Promise<ServerIdentity> {
    validateCertificateFields(cert, nowMs);
    await importP256PublicKey(cert.publicKeyBase64);

    // Confirm the private key actually signs for cert.publicKeyBase64.
    const probe = new TextEncoder().encode("kripto-server-identity-probe-v1");
    const sig = await signP256(privateKey, probe);
    const valid = await verifyP256Signature(
      cert.publicKeyBase64,
      encodeBase64(sig),
      probe,
    );
    if (!valid) {
      throw new Error(
        "Sunucu özel anahtarı, sertifikadaki açık anahtarla eşleşmiyor.",
      );
    }

    return new ServerIdentity(cert, privateKey);
  }
}

function validateCertificateFields(
  cert: CanonicalCertificate,
  nowMs: number,
): void {
  if (cert.role !== "server") {
    throw new Error(
      `Sunucu sertifikası rolü "server" olmalıdır (gelen: "${cert.role}").`,
    );
  }
  if (!publicKey65Base64Schema.safeParse(cert.publicKeyBase64).success) {
    throw new Error(
      "Sunucu sertifikasındaki publicKeyBase64 65 baytlık sıkıştırılmamış P-256 açık anahtar olmalıdır.",
    );
  }
  if (!signature64Base64Schema.safeParse(cert.signatureBase64).success) {
    throw new Error(
      "Sunucu sertifikasındaki signatureBase64 64 baytlık Base64 imza olmalıdır.",
    );
  }
  if (cert.issuedAt > cert.expiresAt) {
    throw new Error(
      "Sunucu sertifikası geçerlilik aralığı hatalı (issuedAt > expiresAt).",
    );
  }
  if (nowMs > cert.expiresAt) {
    throw new Error(
      `Sunucu sertifikasının süresi dolmuş (expiresAt: ${new Date(cert.expiresAt).toISOString()}).`,
    );
  }
  if (nowMs < cert.issuedAt) {
    throw new Error(
      `Sunucu sertifikası henüz geçerli değil (issuedAt: ${new Date(cert.issuedAt).toISOString()}).`,
    );
  }
}

async function readJsonFile(
  filePath: string,
  label: string,
): Promise<unknown> {
  const resolved = path.resolve(filePath);
  let raw: string;
  try {
    raw = await readFile(resolved, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${label} dosyası okunamadı (${resolved}): ${reason}. ` +
        "Güven kökü ve sunucu özel anahtarının .local/ altında bulunduğundan emin olun.",
    );
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error(`${label} dosyası geçerli bir JSON değil (${resolved}).`);
  }
}

/**
 * Loads the server certificate and private ECDSA P-256 JWK from disk and verifies
 * schema, validity period, curve integrity, and public/private key agreement.
 */
export async function loadServerIdentityFromFiles(
  certPath: string,
  privateKeyPath: string,
  nowMs = Date.now(),
): Promise<ServerIdentity> {
  const rawCert = await readJsonFile(certPath, "Sunucu sertifikası");
  if (
    rawCert !== null &&
    typeof rawCert === "object" &&
    "privateKeyJwk" in rawCert
  ) {
    throw new Error(
      "Sunucu sertifika dosyası özel anahtar (privateKeyJwk) içeremez. " +
        "Özel anahtarı .local/dev-server-private-key.jwk dosyasına ayırın.",
    );
  }

  const parsedCert = canonicalCertificateSchema.safeParse(rawCert);
  if (!parsedCert.success) {
    throw new Error(
      `Sunucu sertifikası şema doğrulamasından geçemedi (${path.resolve(certPath)}).`,
    );
  }
  const cert = parsedCert.data;
  validateCertificateFields(cert, nowMs);
  await importP256PublicKey(cert.publicKeyBase64);

  const rawJwk = await readJsonFile(privateKeyPath, "Sunucu özel anahtarı");
  if (rawJwk === null || typeof rawJwk !== "object") {
    throw new Error("Sunucu özel anahtar JWK nesnesi geçersiz.");
  }
  const jwk = rawJwk as JsonWebKey;
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.d !== "string") {
    throw new Error(
      "Sunucu özel anahtarı geçerli bir ECDSA P-256 private JWK olmalıdır.",
    );
  }

  const derivedPublicKeyBase64 = p256PublicKeyBase64FromJwk(jwk);
  if (derivedPublicKeyBase64 !== cert.publicKeyBase64) {
    throw new Error(
      "Sunucu özel anahtarı (.local JWK), sertifikadaki açık anahtarla eşleşmiyor.",
    );
  }

  let privateKey: CryptoKey;
  try {
    privateKey = await globalThis.crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Sunucu özel anahtarı içe aktarılamadı (${path.resolve(privateKeyPath)}): ${reason}`,
    );
  }

  return ServerIdentity.fromKeyPair(cert, privateKey, nowMs);
}
