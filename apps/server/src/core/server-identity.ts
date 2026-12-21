import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ecdsaP256PublicKeyRawFromJwk,
  encodeBase64,
  importEcdsaP256PrivateKeyJwk,
  importEcdsaP256PublicKey,
  parseP256PublicKeyBase64,
  signEcdsaP256Sha256,
  verifyEcdsaP256Sha256Base64,
} from "@kripto/crypto";
import type { EcdsaP256PrivateKeyJwk } from "@kripto/crypto";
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

type CryptoKeyLike = Parameters<typeof signEcdsaP256Sha256>[0];

/**
 * Holds the server's public ECDSA P-256 certificate and non-exportable private signing key.
 * Loaded fail-fast at startup from separate public cert and local private JWK files.
 */
export class ServerIdentity {
  public readonly cert: CanonicalCertificate;
  private readonly privateKey: CryptoKeyLike;

  constructor(cert: CanonicalCertificate, privateKey: CryptoKeyLike) {
    this.cert = cert;
    this.privateKey = privateKey;
  }

  /** Signs raw bytes with the server's ECDSA P-256 key, returning a 64-byte IEEE P1363 signature. */
  public async signBytes(data: Uint8Array): Promise<Uint8Array> {
    return signEcdsaP256Sha256(this.privateKey, data);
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
    privateKey: CryptoKeyLike,
    nowMs = Date.now(),
  ): Promise<ServerIdentity> {
    validateCertificateFields(cert, nowMs);
    await importEcdsaP256PublicKey(parseP256PublicKeyBase64(cert.publicKeyBase64));

    // Confirm the private key actually signs for cert.publicKeyBase64.
    const probe = new TextEncoder().encode("kripto-server-identity-probe-v1");
    const sig = await signEcdsaP256Sha256(privateKey, probe);
    const valid = await verifyEcdsaP256Sha256Base64(
      cert.publicKeyBase64,
      probe,
      encodeBase64(sig),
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
  if (cert.issuedAt >= cert.expiresAt) {
    throw new Error(
      "Sunucu sertifikası geçerlilik aralığı hatalı (issuedAt >= expiresAt).",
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

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);

async function resolveReadablePath(filePath: string): Promise<string> {
  if (path.isAbsolute(filePath)) {
    return filePath;
  }
  const cwdCandidate = path.resolve(process.cwd(), filePath);
  try {
    await access(cwdCandidate);
    return cwdCandidate;
  } catch {
    return path.resolve(REPO_ROOT, filePath);
  }
}

async function readJsonFile(
  filePath: string,
  label: string,
): Promise<{ data: unknown; resolvedPath: string }> {
  const resolvedPath = await resolveReadablePath(filePath);
  let raw: string;
  try {
    raw = await readFile(resolvedPath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${label} dosyası okunamadı (${resolvedPath}): ${reason}. ` +
        "Güven kökü ve sunucu özel anahtarının .local/ altında bulunduğundan emin olun.",
    );
  }

  try {
    return { data: JSON.parse(raw) as unknown, resolvedPath };
  } catch {
    throw new Error(
      `${label} dosyası geçerli bir JSON değil (${resolvedPath}).`,
    );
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
  const { data: rawCert, resolvedPath: resolvedCertPath } = await readJsonFile(
    certPath,
    "Sunucu sertifikası",
  );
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
      `Sunucu sertifikası şema doğrulamasından geçemedi (${resolvedCertPath}).`,
    );
  }
  const cert = parsedCert.data;

  const { data: rawJwk, resolvedPath: resolvedKeyPath } = await readJsonFile(
    privateKeyPath,
    "Sunucu özel anahtarı",
  );
  if (rawJwk === null || typeof rawJwk !== "object") {
    throw new Error("Sunucu özel anahtar JWK nesnesi geçersiz.");
  }
  const jwk = rawJwk as Partial<EcdsaP256PrivateKeyJwk>;
  if (
    jwk.kty !== "EC" ||
    jwk.crv !== "P-256" ||
    typeof jwk.d !== "string" ||
    typeof jwk.x !== "string" ||
    typeof jwk.y !== "string"
  ) {
    throw new Error(
      "Sunucu özel anahtarı geçerli bir ECDSA P-256 private JWK olmalıdır.",
    );
  }

  const validJwk = jwk as EcdsaP256PrivateKeyJwk;
  const derivedPublicKeyBase64 = encodeBase64(
    ecdsaP256PublicKeyRawFromJwk(validJwk),
  );
  if (derivedPublicKeyBase64 !== cert.publicKeyBase64) {
    throw new Error(
      "Sunucu özel anahtarı (.local JWK), sertifikadaki açık anahtarla eşleşmiyor.",
    );
  }

  let privateKey: CryptoKeyLike;
  try {
    privateKey = await importEcdsaP256PrivateKeyJwk(validJwk);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Sunucu özel anahtarı içe aktarılamadı (${resolvedKeyPath}): ${reason}`,
    );
  }

  return ServerIdentity.fromKeyPair(cert, privateKey, nowMs);
}
