import { InvalidCertificateError, InvalidPayloadError } from "../signatures/errors.ts";
import {
	fingerprintPublicKeyHex,
	importEcdsaP256PublicKey,
	parseP256PublicKeyBase64,
	signEcdsaP256Sha256Base64,
	verifyEcdsaP256Sha256Base64,
} from "../signatures/ecdsa.ts";
import { decodeBase64, utf8 } from "../common/bytes.ts";
import { ECDSA_P256_SIGNATURE_LENGTH_BYTES } from "../common/constants.ts";
import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";

/**
 * Basit, tek seviyeli sertifika modeli: pinlenmiş bir Root CA, bir öznenin (subject) açık anahtarını imzalar.
 * X.509 değil; yalnızca bu projenin ihtiyacı olan alanları taşır ve imzalanan baytlar KANONİKTİR.
 *
 * İmzalanan bayt dizisi (docs/protocol.md ve `@kripto/protocol` `buildCertificateSigningBytes` ile aynı):
 *   UTF-8( JSON.stringify([ "kripto-cert-v1", 1, subjectId, role, publicKeyBase64, issuedAt, expiresAt, issuer ]) )
 * Alan sırası ve alan ayrımı (domain) sabittir; bu yüzden bir alanı başka bir alanmış gibi göstermek mümkün değildir.
 */

export const CERTIFICATE_SIGNING_DOMAIN = "kripto-cert-v1" as const;
export const CERTIFICATE_VERSION = 1 as const;

/** İstemci saatinin sunucudan biraz geride/ileride olmasına tanınan tolerans (yalnızca "henüz geçerli değil" için). */
export const DEFAULT_CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

export type CertificateRole = "server" | "client";

export interface CertificateBody {
	version: typeof CERTIFICATE_VERSION;
	subjectId: string;
	role: CertificateRole;
	/** 65 baytlık ham P-256 açık anahtarı, Base64. */
	publicKeyBase64: string;
	/** Başlangıç, Unix epoch milisaniye. */
	issuedAt: number;
	/** Bitiş, Unix epoch milisaniye. */
	expiresAt: number;
	issuer: string;
}

export interface CanonicalCertificate extends CertificateBody {
	/** Root CA'nın `CertificateBody` kanonik baytları üzerindeki 64 baytlık P1363 ECDSA imzası, Base64. */
	signatureBase64: string;
}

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

/** Sertifika gövdesinin imzalanan kanonik JSON metni. */
export function buildCanonicalCertificateString(body: CertificateBody): string {
	return JSON.stringify([
		CERTIFICATE_SIGNING_DOMAIN,
		body.version,
		body.subjectId,
		body.role,
		body.publicKeyBase64,
		body.issuedAt,
		body.expiresAt,
		body.issuer,
	]);
}

/** Sertifika gövdesinin imzalanan kanonik baytları (UTF-8). */
export function buildCanonicalCertificateBytes(body: CertificateBody): Uint8Array {
	return utf8(buildCanonicalCertificateString(body));
}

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

