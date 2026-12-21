import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildCanonicalCertificateBytes,
	buildCanonicalCertificateString,
	type CanonicalCertificate,
	type CertificateBody,
	DEFAULT_CLOCK_SKEW_TOLERANCE_MS,
	signCanonicalCertificate,
	verifyCanonicalCertificate,
} from "../certificates/certificate.ts";
import { encodeBase64 } from "../common/bytes.ts";
import { generateEcdsaP256KeyPair } from "../signatures/ecdsa.ts";
import { InvalidCertificateError } from "../signatures/errors.ts";
import { buildCertificateSigningBytes } from "@kripto/protocol";
import { toHex } from "./test-helpers.ts";

const ISSUER = "Kripto Test Root CA";
const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

async function setup() {
	const root = await generateEcdsaP256KeyPair();
	const server = await generateEcdsaP256KeyPair();
	const body: CertificateBody = {
		version: 1,
		subjectId: "kripto-server-test",
		role: "server",
		publicKeyBase64: server.publicKeyBase64,
		issuedAt: NOW - DAY,
		expiresAt: NOW + 365 * DAY,
		issuer: ISSUER,
	};
	const cert = await signCanonicalCertificate(root.privateKey, body);
	const options = {
		trustedRootPublicKeyBase64: root.publicKeyBase64,
		expectedIssuer: ISSUER,
		expectedRole: "server" as const,
		now: NOW,
	};
	return { root, server, body, cert, options };
}

const isInvalidCert = (error: unknown) =>
	error instanceof InvalidCertificateError && error.code === "INVALID_CERT";

describe("Canonical certificate bytes", () => {
	it("serializes signed fields in a fixed-order JSON array", () => {
		const text = buildCanonicalCertificateString({
			version: 1,
			subjectId: "server-1",
			role: "server",
			publicKeyBase64: "PK",
			issuedAt: 1000,
			expiresAt: 2000,
			issuer: "Issuer",
		});
		assert.equal(text, '["kripto-cert-v1",1,"server-1","server","PK",1000,2000,"Issuer"]');
	});

	it("matches @kripto/protocol buildCertificateSigningBytes byte-for-byte (drift protection)", async () => {
		const { body } = await setup();
		assert.equal(
			toHex(buildCanonicalCertificateBytes(body)),
			toHex(buildCertificateSigningBytes(body)),
		);
	});
});

describe("verifyCanonicalCertificate: valid certificate", () => {
	it("verifies against pinned root and returns expected client fields", async () => {
		const { cert, server, options } = await setup();
		const verified = await verifyCanonicalCertificate(cert, options);
		assert.equal(verified.subjectId, "kripto-server-test");
		assert.equal(verified.role, "server");
		assert.equal(verified.issuer, ISSUER);
		assert.equal(verified.publicKeyBase64, server.publicKeyBase64);
		assert.match(verified.fingerprintHex, /^[0-9a-f]{64}$/);
		assert.equal(verified.issuedAt, NOW - DAY);
		assert.equal(verified.expiresAt, NOW + 365 * DAY);
	});

	it("verifies after JSON round-trip and ignores unknown extra fields", async () => {
		const { cert, options } = await setup();
		const wire = JSON.parse(JSON.stringify({ ...cert, unknownField: "ignored" }));
		await assert.doesNotReject(() => verifyCanonicalCertificate(wire, options));
	});
});

describe("verifyCanonicalCertificate: attacks and corruption (all INVALID_CERT)", () => {
	it("rejects mutation of any signed field", async () => {
		const { cert, options } = await setup();
		const other = await generateEcdsaP256KeyPair();
		const mutations: Array<[string, (c: Record<string, unknown>) => void]> = [
			["subjectId", (c) => { c.subjectId = "other-server"; }],
			["role", (c) => { c.role = "client"; }],
			["publicKeyBase64", (c) => { c.publicKeyBase64 = other.publicKeyBase64; }],
			["issuedAt", (c) => { c.issuedAt = (c.issuedAt as number) - 1; }],
			["expiresAt", (c) => { c.expiresAt = (c.expiresAt as number) + 1; }],
			["issuer", (c) => { c.issuer = "Fake CA"; }],
			["version", (c) => { c.version = 2; }],
		];
		for (const [name, mutate] of mutations) {
			const forged = { ...cert } as Record<string, unknown>;
			mutate(forged);
			await assert.rejects(() => verifyCanonicalCertificate(forged, options), isInvalidCert, name);
		}
	});

	it("rejects flipping every bit of the signature", async () => {
		const { cert, options } = await setup();
		const signature = Buffer.from(cert.signatureBase64, "base64");
		for (let byte = 0; byte < signature.length; byte += 1) {
			for (let bit = 0; bit < 8; bit += 1) {
				const tampered = Uint8Array.from(signature);
				tampered[byte] = (tampered[byte] as number) ^ (1 << bit);
				await assert.rejects(
					() => verifyCanonicalCertificate({ ...cert, signatureBase64: encodeBase64(tampered) }, options),
					isInvalidCert,
				);
			}
		}
	});

	it("rejects certificate signed by another root even with the same issuer name (pinning)", async () => {
		const { body, options } = await setup();
		const attackerRoot = await generateEcdsaP256KeyPair();
		const forged = await signCanonicalCertificate(attackerRoot.privateKey, body); // same issuer string
		await assert.rejects(() => verifyCanonicalCertificate(forged, options), isInvalidCert);
	});

	it("rejects mismatched expected issuer, role, or pinned root", async () => {
		const { cert, options } = await setup();
		const unrelated = await generateEcdsaP256KeyPair();
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, expectedIssuer: "Other CA" }), isInvalidCert);
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, expectedRole: "client" }), isInvalidCert);
		await assert.rejects(
			() => verifyCanonicalCertificate(cert, { ...options, trustedRootPublicKeyBase64: unrelated.publicKeyBase64 }),
			isInvalidCert,
		);
		await assert.rejects(
			() => verifyCanonicalCertificate(cert, { ...options, trustedRootPublicKeyBase64: "corrupted!" }),
			isInvalidCert,
		);
	});

	it("validity window: rejects expired and not-yet-valid certificates", async () => {
		const { cert, options } = await setup();
		await assert.doesNotReject(() => verifyCanonicalCertificate(cert, { ...options, now: cert.expiresAt }));
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, now: cert.expiresAt + 1 }), isInvalidCert);

		// Accepted within clock skew tolerance (default 5 min), rejected beyond it.
		const withinSkew = cert.issuedAt - DEFAULT_CLOCK_SKEW_TOLERANCE_MS + 1000;
		const beyondSkew = cert.issuedAt - DEFAULT_CLOCK_SKEW_TOLERANCE_MS - 1000;
		await assert.doesNotReject(() => verifyCanonicalCertificate(cert, { ...options, now: withinSkew }));
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, now: beyondSkew }), isInvalidCert);
		await assert.rejects(
			() => verifyCanonicalCertificate(cert, { ...options, now: cert.issuedAt - 1, clockSkewToleranceMs: 0 }),
			isInvalidCert,
		);
	});

	it("rejects non-object inputs and missing or wrong-typed fields", async () => {
		const { cert, options } = await setup();
		for (const input of [null, undefined, "certificate", 42, true, [], [cert]]) {
			await assert.rejects(() => verifyCanonicalCertificate(input, options), isInvalidCert);
		}
		for (const field of Object.keys(cert)) {
			const missing = { ...cert } as Record<string, unknown>;
			delete missing[field];
			await assert.rejects(() => verifyCanonicalCertificate(missing, options), isInvalidCert, `missing ${field}`);
		}
		const bad: Array<[string, unknown]> = [
			["subjectId", ""],
			["subjectId", 7],
			["issuer", ""],
			["role", "admin"],
			["issuedAt", "1"],
			["issuedAt", 1.5],
			["issuedAt", -1],
			["expiresAt", Number.NaN],
			["expiresAt", Number.MAX_SAFE_INTEGER + 1],
			["publicKeyBase64", ""],
			["signatureBase64", ""],
		];
		for (const [field, value] of bad) {
			await assert.rejects(
				() => verifyCanonicalCertificate({ ...cert, [field]: value }, options),
				isInvalidCert,
				`${field}=${String(value)}`,
			);
		}
		// issuedAt >= expiresAt
		await assert.rejects(
			() => verifyCanonicalCertificate({ ...cert, issuedAt: cert.expiresAt }, options),
			isInvalidCert,
		);
	});

	it("rejects malformed public keys and signatures (invalid Base64, wrong length, off-curve point)", async () => {
		const { cert, options } = await setup();
		const offCurve = Buffer.from(cert.publicKeyBase64, "base64");
		offCurve[64] = (offCurve[64] as number) ^ 0xff;
		for (const publicKeyBase64 of ["%%%", encodeBase64(new Uint8Array(65)), encodeBase64(offCurve), encodeBase64(new Uint8Array(33))]) {
			await assert.rejects(() => verifyCanonicalCertificate({ ...cert, publicKeyBase64 }, options), isInvalidCert);
		}
		for (const signatureBase64 of ["%%%", encodeBase64(new Uint8Array(63)), encodeBase64(new Uint8Array(65)), encodeBase64(new Uint8Array(64))]) {
			await assert.rejects(() => verifyCanonicalCertificate({ ...cert, signatureBase64 }, options), isInvalidCert);
		}
	});
});

describe("signCanonicalCertificate", () => {
	it("refuses to embed an off-curve public key into a certificate", async () => {
		const { root, body } = await setup();
		const offCurve = Buffer.from(body.publicKeyBase64, "base64");
		offCurve[64] = (offCurve[64] as number) ^ 0xff;
		await assert.rejects(
			() => signCanonicalCertificate(root.privateKey, { ...body, publicKeyBase64: encodeBase64(offCurve) }),
			isInvalidCert,
		);
	});

	it("emits only the documented 8 fields (no private key fields)", async () => {
		const { cert } = await setup();
		assert.deepEqual(
			Object.keys(cert).sort(),
			["expiresAt", "issuedAt", "issuer", "publicKeyBase64", "role", "signatureBase64", "subjectId", "version"],
		);
		const asRecord: CanonicalCertificate = cert;
		assert.equal(asRecord.version, 1);
	});
});
