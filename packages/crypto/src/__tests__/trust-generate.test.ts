import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it } from "node:test";
import { verifyCanonicalCertificate } from "../certificates/certificate.ts";
import {
	type EcdsaP256PrivateKeyJwk,
	ecdsaP256PublicKeyRawFromJwk,
	fingerprintPublicKeyHex,
	importEcdsaP256PrivateKeyJwk,
	signEcdsaP256Sha256,
	verifyEcdsaP256Sha256,
} from "../signatures/ecdsa.ts";
import {
	CRYPTO_PACKAGE_DIR,
	DEFAULT_ISSUER,
	generateTrustMaterial,
	REPO_ROOT,
	ROOT_CA_KEY_FILE,
	SERVER_KEY_FILE,
} from "../../scripts/trust-generate.ts";
import { encodeBase64 } from "../common/bytes.ts";

const NOW = 1_800_000_000_000;

function makeOptions() {
	const base = mkdtempSync(path.join(os.tmpdir(), "kripto-trust-"));
	return {
		base,
		options: {
			outDir: path.join(base, "secret"),
			certOut: path.join(base, "public", "dev-server-cert.json"),
			anchorOut: path.join(base, "public", "dev-trust-anchor.ts"),
			requireGitIgnoredOutDir: false,
			now: NOW,
		},
	};
}

const readJwk = (file: string): EcdsaP256PrivateKeyJwk => JSON.parse(readFileSync(file, "utf8"));

/** `true`: Git ignores the path, `false`: not ignored, `null`: Git could not determine (not installed or outside repo). */
function gitIgnores(file: string): boolean | null {
	try {
		execFileSync("git", ["check-ignore", "-q", "--", file], { cwd: REPO_ROOT, stdio: "ignore" });
		return true;
	} catch (error) {
		return (error as { status?: number }).status === 1 ? false : null;
	}
}

describe("trust:generate (trust material generation)", () => {
	it("generates keys, certificate, and trust anchor; certificate verifies against generated root", async () => {
		const { base, options } = makeOptions();
		try {
			const result = await generateTrustMaterial(options);
			for (const file of Object.values(result.files)) {
				assert.ok(existsSync(file), `${file} was not created`);
			}
			assert.equal(result.issuer, DEFAULT_ISSUER);

			const cert = JSON.parse(readFileSync(result.files.certificate, "utf8"));
			const verified = await verifyCanonicalCertificate(cert, {
				trustedRootPublicKeyBase64: result.rootCaPublicKeyBase64,
				expectedIssuer: DEFAULT_ISSUER,
				expectedRole: "server",
				now: NOW,
			});
			assert.equal(verified.fingerprintHex, result.serverFingerprintHex);
			assert.ok(cert.expiresAt - cert.issuedAt > 9 * 365 * 24 * 60 * 60 * 1000); // default 10 years

			// Generated TypeScript module is importable and exports the expected constants.
			const anchor = await import(pathToFileURL(result.files.anchor).href);
			assert.equal(anchor.DEV_ROOT_CA_PUBLIC_KEY_BASE64, result.rootCaPublicKeyBase64);
			assert.equal(anchor.DEV_ROOT_CA_ISSUER, DEFAULT_ISSUER);
			assert.equal(anchor.DEV_ROOT_CA_FINGERPRINT_HEX, await fingerprintPublicKeyHex(result.rootCaPublicKeyBase64));
		} finally {
			rmSync(base, { recursive: true, force: true });
		}
	});

	it("never leaks private key material into public files (certificate, trust anchor)", async () => {
		const { base, options } = makeOptions();
		try {
			const result = await generateTrustMaterial(options);
			const rootJwk = readJwk(result.files.rootCaPrivateKey);
			const serverJwk = readJwk(result.files.serverPrivateKey);
			assert.ok(rootJwk.d.length > 20 && serverJwk.d.length > 20);
			assert.notEqual(rootJwk.d, serverJwk.d);

			for (const file of [result.files.certificate, result.files.anchor]) {
				const text = readFileSync(file, "utf8");
				assert.ok(!text.includes(rootJwk.d), `${file} contains Root CA private key`);
				assert.ok(!text.includes(serverJwk.d), `${file} contains server private key`);
			}
			// Return value must not carry secret material either.
			assert.ok(!JSON.stringify(result).includes(serverJwk.d));
			assert.ok(!JSON.stringify(result).includes(rootJwk.d));
		} finally {
			rmSync(base, { recursive: true, force: true });
		}
	});

	it("server private key matches certificate public key and produces verifiable signatures", async () => {
		const { base, options } = makeOptions();
		try {
			const result = await generateTrustMaterial(options);
			const serverJwk = readJwk(result.files.serverPrivateKey);
			assert.equal(
				encodeBase64(ecdsaP256PublicKeyRawFromJwk(serverJwk)),
				result.serverCertificate.publicKeyBase64,
			);
			const key = await importEcdsaP256PrivateKeyJwk(serverJwk);
			const probe = new TextEncoder().encode("server key consistency check");
			const signature = await signEcdsaP256Sha256(key, probe);
			assert.equal(
				await verifyEcdsaP256Sha256(ecdsaP256PublicKeyRawFromJwk(serverJwk), probe, signature),
				true,
			);
			// Root CA and server keys must be distinct (server cannot self-sign).
			assert.notEqual(readJwk(result.files.rootCaPrivateKey).d, serverJwk.d);
		} finally {
			rmSync(base, { recursive: true, force: true });
		}
	});

	it("refuses to overwrite existing trust material without --force; regenerates with --force", async () => {
		const { base, options } = makeOptions();
		try {
			const first = await generateTrustMaterial(options);
			const before = readFileSync(first.files.serverPrivateKey, "utf8");

			await assert.rejects(() => generateTrustMaterial(options), /zaten var/);
			assert.equal(readFileSync(first.files.serverPrivateKey, "utf8"), before);

			const second = await generateTrustMaterial({ ...options, force: true });
			assert.notEqual(second.rootCaPublicKeyBase64, first.rootCaPublicKeyBase64);
			assert.notEqual(readFileSync(second.files.serverPrivateKey, "utf8"), before);
		} finally {
			rmSync(base, { recursive: true, force: true });
		}
	});

	it("rejects invalid validity periods and writes nothing", async () => {
		const { base, options } = makeOptions();
		try {
			for (const validityYears of [0, -1, 51, Number.NaN]) {
				await assert.rejects(() => generateTrustMaterial({ ...options, validityYears }), RangeError);
			}
			assert.ok(!existsSync(path.join(options.outDir, SERVER_KEY_FILE)));
		} finally {
			rmSync(base, { recursive: true, force: true });
		}
	});

	it("repository .gitignore hides the secret .local directory from Git", (t) => {
		const repoRoot = path.resolve(CRYPTO_PACKAGE_DIR, "..", "..");
		const verdict = gitIgnores(path.join(repoRoot, ".local", SERVER_KEY_FILE));
		if (verdict === null) {
			return t.skip("git could not determine ignore status");
		}
		assert.equal(verdict, true, ".local/ at repository root is not ignored by Git; private keys could leak");
		assert.equal(gitIgnores(path.join(repoRoot, ".local", ROOT_CA_KEY_FILE)), true);
	});

	it("refuses to write private keys into a directory not ignored by Git", async (t) => {
		const unignored = path.join(CRYPTO_PACKAGE_DIR, "__unignored-test-dir__");
		if (gitIgnores(path.join(unignored, SERVER_KEY_FILE)) !== false) {
			return t.skip("git could not confirm this path is unignored");
		}
		const { base, options } = makeOptions();
		try {
			await assert.rejects(
				() => generateTrustMaterial({ ...options, outDir: unignored, requireGitIgnoredOutDir: true }),
				/Git tarafından yok sayılmıyor/,
			);
			assert.ok(!existsSync(path.join(unignored, SERVER_KEY_FILE)), "private key was written anyway");
			assert.ok(!existsSync(path.join(unignored, ROOT_CA_KEY_FILE)));
		} finally {
			rmSync(unignored, { recursive: true, force: true });
			rmSync(base, { recursive: true, force: true });
		}
	});
});
