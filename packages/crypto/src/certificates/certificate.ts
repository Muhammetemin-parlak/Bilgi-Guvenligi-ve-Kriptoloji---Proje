import {
	buildCertificateSigningBytes,
	buildCertificateSigningString,
	CERTIFICATE_SIGNING_DOMAIN,
	type CanonicalCertificate,
	type CertificateSigningInput,
} from "@kripto/protocol";
import { InvalidCertificateError, InvalidPayloadError } from "../signatures/errors.ts";
import {
	fingerprintPublicKeyHex,
	importEcdsaP256PublicKey,
	parseP256PublicKeyBase64,
	signEcdsaP256Sha256Base64,
	verifyEcdsaP256Sha256Base64,
} from "../signatures/ecdsa.ts";
import { decodeBase64 } from "../common/bytes.ts";
import { ECDSA_P256_SIGNATURE_LENGTH_BYTES } from "../common/constants.ts";
import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";

/**
 * Single-level canonical certificate model: a pinned Root CA signs a subject's public key.
 * Signing bytes are delegated directly to `@kripto/protocol` (`buildCertificateSigningBytes`)
 * so wire format and verification share a single canonical source of truth.
 */

export { CERTIFICATE_SIGNING_DOMAIN };
export const CERTIFICATE_VERSION = 1 as const;

/** Tolerance for clock skew between client and server (applied only to `issuedAt`). */
export const DEFAULT_CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

export type CertificateRole = CanonicalCertificate["role"];
export type CertificateBody = CertificateSigningInput;
export type { CanonicalCertificate };

export interface VerifyCertificateOptions {
	/** İstemciye DERLENMİŞ (pinlenmiş) Root CA açık anahtarı. Sertifikanın kendi `issuer` alanına güvenilmez. */
	trustedRootPublicKeyBase64: string;
	/** Beklenen veren adı (pinlenmiş anahtarla birlikte denetlenir). */
	expectedIssuer: string;
	/** Beklenen rol; farklı rolde bir sertifika (örn. istemci sertifikasıyla sunucu taklidi) reddedilir. */
	expectedRole: CertificateRole;
	/** Geçerlilik denetimi için "şimdi" (ms). Varsayılan `Date.now()`; testlerde sabitlenebilir. */
	now?: number;
	clockSkewToleranceMs?: number;
}

export interface VerifiedCertificate {
	subjectId: string;
	role: CertificateRole;
	issuer: string;
	publicKeyBase64: string;
	/** Özne açık anahtarının SHA-256 parmak izi (küçük harfli 64 karakter hex). */
	fingerprintHex: string;
	issuedAt: number;
	expiresAt: number;
}

/** Canonical JSON string signed over a certificate body (re-exported from `@kripto/protocol`). */
export const buildCanonicalCertificateString = buildCertificateSigningString;

/** Canonical UTF-8 bytes signed over a certificate body (re-exported from `@kripto/protocol`). */
export const buildCanonicalCertificateBytes = buildCertificateSigningBytes;

function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.length > 0;
}

function isTimestamp(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Bilinmeyen bir nesneden sertifika alanlarını katı şekilde çıkarır; eksik ya da yanlış tipte alan reddedilir. */
function parseCertificate(cert: unknown): CanonicalCertificate {
	if (typeof cert !== "object" || cert === null || Array.isArray(cert)) {
		throw new InvalidCertificateError("Sertifika bir nesne olmalı");
	}
	const c = cert as Record<string, unknown>;
	if (c.version !== CERTIFICATE_VERSION) {
		throw new InvalidCertificateError("Desteklenmeyen sertifika sürümü");
	}
	if (!isNonEmptyString(c.subjectId) || !isNonEmptyString(c.issuer)) {
		throw new InvalidCertificateError("Sertifikada subjectId ve issuer boş olamaz");
	}
	if (c.role !== "server" && c.role !== "client") {
		throw new InvalidCertificateError("Sertifika rolü 'server' ya da 'client' olmalı");
	}
	if (!isNonEmptyString(c.publicKeyBase64) || !isNonEmptyString(c.signatureBase64)) {
		throw new InvalidCertificateError("Sertifikada açık anahtar ve imza zorunlu");
	}
	if (!isTimestamp(c.issuedAt) || !isTimestamp(c.expiresAt) || c.issuedAt >= c.expiresAt) {
		throw new InvalidCertificateError("Sertifika geçerlilik aralığı geçersiz");
	}
	return {
		version: CERTIFICATE_VERSION,
		subjectId: c.subjectId,
		role: c.role,
		publicKeyBase64: c.publicKeyBase64,
		issuedAt: c.issuedAt,
		expiresAt: c.expiresAt,
		issuer: c.issuer,
		signatureBase64: c.signatureBase64,
	};
}

/**
 * Root CA özel anahtarıyla bir sertifika düzenler (yalnızca `trust:generate` ve testler kullanır;
 * çalışan sunucu CA özel anahtarını ASLA görmez).
 */
export async function signCanonicalCertificate(
	rootPrivateKey: CryptoKeyHandle,
	body: CertificateBody,
): Promise<CanonicalCertificate> {
	if (body.version !== CERTIFICATE_VERSION) {
		throw new InvalidCertificateError("Desteklenmeyen sertifika sürümü");
	}
	try {
		await importEcdsaP256PublicKey(parseP256PublicKeyBase64(body.publicKeyBase64));
	} catch (cause) {
		throw new InvalidCertificateError("Sertifikaya konacak açık anahtar geçerli bir P-256 noktası değil", { cause });
	}
	const signatureBase64 = await signEcdsaP256Sha256Base64(rootPrivateKey, buildCanonicalCertificateBytes(body));
	return { ...body, signatureBase64 };
}

/**
 * Sertifikayı pinlenmiş kök anahtara karşı doğrular. Başarısızlıkta HER ZAMAN `InvalidCertificateError`
 * (INVALID_CERT) fırlatır. Sıra: biçim → veren → rol → açık anahtar → imza → geçerlilik süresi.
 */
export async function verifyCanonicalCertificate(
	cert: unknown,
	options: VerifyCertificateOptions,
): Promise<VerifiedCertificate> {
	const parsed = parseCertificate(cert);

	if (parsed.issuer !== options.expectedIssuer) {
		throw new InvalidCertificateError("Sertifikayı veren beklenen Root CA değil");
	}
	if (parsed.role !== options.expectedRole) {
		throw new InvalidCertificateError(`Sertifika rolü beklenen '${options.expectedRole}' değil`);
	}

	try {
		// Yalnızca biçim denetimi: pinlenmiş kök anahtar bozuksa imza adımına geçmeden net bir hata ver.
		parseP256PublicKeyBase64(options.trustedRootPublicKeyBase64);
	} catch (cause) {
		throw new InvalidCertificateError("Pinlenmiş Root CA açık anahtarı geçersiz", { cause });
	}

	try {
		const signature = decodeBase64(parsed.signatureBase64);
		if (signature.length !== ECDSA_P256_SIGNATURE_LENGTH_BYTES) {
			throw new InvalidPayloadError("İmza 64 bayt değil");
		}
		const subjectKey = parseP256PublicKeyBase64(parsed.publicKeyBase64);
		// Eğri dışı / bozuk özne anahtarını imzadan önce reddet.
		await importEcdsaP256PublicKey(subjectKey);
	} catch (cause) {
		throw new InvalidCertificateError("Sertifikadaki açık anahtar ya da imza biçimsiz", { cause });
	}

	const signatureOk = await verifyEcdsaP256Sha256Base64(
		options.trustedRootPublicKeyBase64,
		buildCanonicalCertificateBytes(parsed),
		parsed.signatureBase64,
	);
	if (!signatureOk) {
		throw new InvalidCertificateError("Sertifika imzası pinlenmiş Root CA ile doğrulanamadı");
	}

	const now = options.now ?? Date.now();
	const skew = options.clockSkewToleranceMs ?? DEFAULT_CLOCK_SKEW_TOLERANCE_MS;
	if (now + skew < parsed.issuedAt) {
		throw new InvalidCertificateError("Sertifika henüz geçerli değil");
	}
	if (now > parsed.expiresAt) {
		throw new InvalidCertificateError("Sertifikanın süresi dolmuş");
	}

	return {
		subjectId: parsed.subjectId,
		role: parsed.role,
		issuer: parsed.issuer,
		publicKeyBase64: parsed.publicKeyBase64,
		fingerprintHex: await fingerprintPublicKeyHex(parsed.publicKeyBase64),
		issuedAt: parsed.issuedAt,
		expiresAt: parsed.expiresAt,
	};
}

