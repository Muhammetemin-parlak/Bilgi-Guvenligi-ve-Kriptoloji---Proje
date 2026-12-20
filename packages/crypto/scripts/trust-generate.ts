import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	type CanonicalCertificate,
	signCanonicalCertificate,
	verifyCanonicalCertificate,
} from "../src/certificates/certificate.ts";
import {
	ecdsaP256PublicKeyRawFromJwk,
	exportEcdsaP256PrivateKeyJwk,
	fingerprintPublicKeyHex,
	generateEcdsaP256KeyPair,
	importEcdsaP256PrivateKeyJwk,
	signEcdsaP256Sha256,
	verifyEcdsaP256Sha256,
} from "../src/signatures/ecdsa.ts";
import { encodeBase64 } from "../src/common/bytes.ts";

/**
 * `trust:generate`: geliştirme ortamının güven kökünü üretir.
 *
 *   GİZLİ (Git'e girmez):  <outDir>/dev-root-ca-private-key.jwk   Root CA özel anahtarı
 *                          <outDir>/dev-server-private-key.jwk    sunucu özel imza anahtarı
 *   AÇIK  (repoya girer):  <anchorOut>   pinlenmiş Root CA açık anahtarı (istemciye derlenir)
 *                          <certOut>     Root CA'nın imzaladığı sunucu sertifikası (özel anahtar İÇERMEZ)
 *
 * Tek seferlik çalıştırılır. Var olan anahtarların üzerine `--force` olmadan yazmaz, çünkü yeniden üretmek
 * paylaşılmış sunucu anahtarını ve istemcilere pinlenmiş kökü geçersiz kılar.
 */

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const CRYPTO_PACKAGE_DIR = path.resolve(SCRIPT_DIR, "..");
export const REPO_ROOT = path.resolve(CRYPTO_PACKAGE_DIR, "../..");

export const DEFAULT_ISSUER = "Kripto Dev Root CA";
export const DEFAULT_SUBJECT_ID = "kripto-server-dev-1";
export const DEFAULT_VALIDITY_YEARS = 10;

export const ROOT_CA_KEY_FILE = "dev-root-ca-private-key.jwk";
export const SERVER_KEY_FILE = "dev-server-private-key.jwk";

export interface TrustGenerateOptions {
	/** Gizli anahtarların yazılacağı klasör. Git tarafından YOK SAYILAN bir yer olmalıdır. */
	outDir: string;
	/** Açık sunucu sertifikasının (JSON) yazılacağı dosya. */
	certOut: string;
	/** Açık trust anchor TypeScript dosyasının yazılacağı yer. */
	anchorOut: string;
	issuer?: string;
	subjectId?: string;
	validityYears?: number;
	/** Var olan dosyaların üzerine yazmaya izin verir. */
	force?: boolean;
	/** `true` (varsayılan): `outDir` Git tarafından yok sayılmıyorsa özel anahtar YAZILMAZ. */
	requireGitIgnoredOutDir?: boolean;
	now?: number;
}

export interface TrustGenerateResult {
	issuer: string;
	rootCaPublicKeyBase64: string;
	rootCaFingerprintHex: string;
	serverCertificate: CanonicalCertificate;
	serverFingerprintHex: string;
	files: { rootCaPrivateKey: string; serverPrivateKey: string; certificate: string; anchor: string };
}

export function defaultTrustGenerateOptions(): TrustGenerateOptions {
	return {
		outDir: path.join(REPO_ROOT, ".local"),
		certOut: path.join(CRYPTO_PACKAGE_DIR, "certs", "dev-server-cert.json"),
		anchorOut: path.join(CRYPTO_PACKAGE_DIR, "src", "certificates", "dev-trust-anchor.ts"),
	};
}

/** Gizli anahtar dosyasının yolu Git tarafından yok sayılıyor mu? `true`, `false` ya da bilinmiyor (`null`). */
function isIgnoredByGit(filePath: string): boolean | null {
	try {
		execFileSync("git", ["check-ignore", "-q", "--", filePath], { cwd: REPO_ROOT, stdio: "ignore" });
		return true;
	} catch (error) {
		const status = (error as { status?: number }).status;
		return status === 1 ? false : null; // 128 (depo dışı) ya da git yok: karar verilemez
	}
}

export function renderTrustAnchorSource(input: {
	issuer: string;
	publicKeyBase64: string;
	fingerprintHex: string;
}): string {
	return [
		"/**",
		" * ÜRETİLMİŞ DOSYA, elle düzenlemeyin: `pnpm --filter @kripto/crypto trust:generate` ile üretilir.",
		" *",
		" * Pinlenmiş geliştirme Root CA'sının AÇIK anahtarını içerir (özel anahtar burada YOKTUR).",
		" * İstemci, sunucu sertifikasını yalnızca bu anahtarla doğrular; sertifikanın kendi",
		" * `issuer` alanına bakarak başka bir anahtarı kabul etmez.",
		" */",
		`export const DEV_ROOT_CA_ISSUER = ${JSON.stringify(input.issuer)};`,
		"",
		"/** 65 baytlık ham P-256 açık anahtarı (0x04||X||Y), Base64. */",
		`export const DEV_ROOT_CA_PUBLIC_KEY_BASE64 = ${JSON.stringify(input.publicKeyBase64)};`,
		"",
		"/** Root CA açık anahtarının SHA-256 parmak izi (küçük harfli hex); arayüzde göstermek ve elle karşılaştırmak için. */",
		`export const DEV_ROOT_CA_FINGERPRINT_HEX = ${JSON.stringify(input.fingerprintHex)};`,
		"",
	].join("\n");
}

export async function generateTrustMaterial(options: TrustGenerateOptions): Promise<TrustGenerateResult> {
	const issuer = options.issuer ?? DEFAULT_ISSUER;
	const subjectId = options.subjectId ?? DEFAULT_SUBJECT_ID;
	const validityYears = options.validityYears ?? DEFAULT_VALIDITY_YEARS;
	const now = options.now ?? Date.now();

	if (!Number.isFinite(validityYears) || validityYears <= 0 || validityYears > 50) {
		throw new RangeError("Geçerlilik süresi 0 ile 50 yıl arasında olmalı");
	}

	const files = {
		rootCaPrivateKey: path.join(options.outDir, ROOT_CA_KEY_FILE),
		serverPrivateKey: path.join(options.outDir, SERVER_KEY_FILE),
		certificate: options.certOut,
		anchor: options.anchorOut,
	};

	if (options.force !== true) {
		const existing = Object.values(files).filter((file) => existsSync(file));
		if (existing.length > 0) {
			throw new Error(
				`Güven malzemesi zaten var, üzerine yazılmadı:\n  ${existing.join("\n  ")}\n` +
					"Yeniden üretmek paylaşılmış sunucu anahtarını ve istemcilere pinlenmiş kökü geçersiz kılar. " +
					"Gerçekten istiyorsanız --force verin ve yeni dosyaları ekibe yeniden dağıtın.",
			);
		}
	}

	// Gizli anahtarı yazmadan ÖNCE klasörün Git tarafından yok sayıldığını doğrula (boş klasör oluşturmak zararsızdır).
	mkdirSync(options.outDir, { recursive: true });
	if (options.requireGitIgnoredOutDir !== false && isIgnoredByGit(files.serverPrivateKey) === false) {
		throw new Error(
			`Gizli anahtar klasörü Git tarafından yok sayılmıyor: ${options.outDir}\n` +
				"Özel anahtarlar yanlışlıkla commit edilebilirdi, bu yüzden hiçbir şey yazılmadı. " +
				"Depo kökündeki .gitignore dosyasına '.local/' satırını ekleyin ya da --out-dir ile yok sayılan bir klasör verin.",
		);
	}

	const rootCa = await generateEcdsaP256KeyPair({ extractablePrivateKey: true });
	const server = await generateEcdsaP256KeyPair({ extractablePrivateKey: true });

	const serverCertificate = await signCanonicalCertificate(rootCa.privateKey, {
		version: 1,
		subjectId,
		role: "server",
		publicKeyBase64: server.publicKeyBase64,
		issuedAt: now,
		expiresAt: now + Math.round(validityYears * 365.25 * 24 * 60 * 60 * 1000),
		issuer,
	});

	const rootCaJwk = await exportEcdsaP256PrivateKeyJwk(rootCa.privateKey);
	const serverJwk = await exportEcdsaP256PrivateKeyJwk(server.privateKey);

	// Yazmadan önce kendi kendini denetle: sertifika kökle doğrulanmalı, JWK açık anahtarla eşleşmeli,
	// diskten geri okunacak özel anahtarla atılan imza açık anahtarla doğrulanmalı.
	await verifyCanonicalCertificate(serverCertificate, {
		trustedRootPublicKeyBase64: rootCa.publicKeyBase64,
		expectedIssuer: issuer,
		expectedRole: "server",
		now,
	});
	if (encodeBase64(ecdsaP256PublicKeyRawFromJwk(serverJwk)) !== server.publicKeyBase64) {
		throw new Error("Sunucu özel anahtarı JWK'sı, sertifikadaki açık anahtarla eşleşmiyor");
	}
	const probe = crypto.getRandomValues(new Uint8Array(32));
	const reimported = await importEcdsaP256PrivateKeyJwk(serverJwk);
	if (!(await verifyEcdsaP256Sha256(server.publicKeyRaw, probe, await signEcdsaP256Sha256(reimported, probe)))) {
		throw new Error("Üretilen sunucu anahtarı kendi kendini doğrulayamadı");
	}

	const rootCaFingerprintHex = await fingerprintPublicKeyHex(rootCa.publicKeyRaw);
	const serverFingerprintHex = await fingerprintPublicKeyHex(server.publicKeyRaw);

	for (const file of [files.certificate, files.anchor]) {
		mkdirSync(path.dirname(file), { recursive: true });
	}
	writeFileSync(files.rootCaPrivateKey, `${JSON.stringify(rootCaJwk, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
	writeFileSync(files.serverPrivateKey, `${JSON.stringify(serverJwk, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
	writeFileSync(files.certificate, `${JSON.stringify(serverCertificate, null, 2)}\n`, "utf8");
	writeFileSync(
		files.anchor,
		renderTrustAnchorSource({
			issuer,
			publicKeyBase64: rootCa.publicKeyBase64,
			fingerprintHex: rootCaFingerprintHex,
		}),
		"utf8",
	);

	return {
		issuer,
		rootCaPublicKeyBase64: rootCa.publicKeyBase64,
		rootCaFingerprintHex,
		serverCertificate,
		serverFingerprintHex,
		files,
	};
}
