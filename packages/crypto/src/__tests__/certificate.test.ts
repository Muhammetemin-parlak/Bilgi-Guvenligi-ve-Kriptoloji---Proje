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
import { buildCertificateSigningBytes } from "../../../protocol/src/domains/security.ts";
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

describe("Kanonik sertifika baytları", () => {
	it("imzalanan metin alan sırası ve alan ayrımı sabit bir JSON dizisidir", () => {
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

	it("@kripto/protocol'ün buildCertificateSigningBytes çıktısıyla BİREBİR aynıdır (sürüklenme koruması)", async () => {
		const { body } = await setup();
		assert.equal(
			toHex(buildCanonicalCertificateBytes(body)),
			toHex(buildCertificateSigningBytes(body)),
		);
	});
});

describe("verifyCanonicalCertificate: geçerli sertifika", () => {
	it("pinlenmiş kökle doğrular ve istemcinin beklediği alanları döner", async () => {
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

	it("JSON gidiş-dönüşünden (ağdan gelen nesne) sonra da doğrulanır; ek alanlar yok sayılır", async () => {
		const { cert, options } = await setup();
		const wire = JSON.parse(JSON.stringify({ ...cert, bilinmeyenAlan: "yok sayılır" }));
		await assert.doesNotReject(() => verifyCanonicalCertificate(wire, options));
	});
});

describe("verifyCanonicalCertificate: saldırı ve bozulma (hepsi INVALID_CERT)", () => {
	it("imzalı alanlardan herhangi birinin değişmesi reddedilir", async () => {
		const { cert, options } = await setup();
		const other = await generateEcdsaP256KeyPair();
		const mutations: Array<[string, (c: Record<string, unknown>) => void]> = [
			["subjectId", (c) => { c.subjectId = "baska-sunucu"; }],
			["role", (c) => { c.role = "client"; }],
			["publicKeyBase64", (c) => { c.publicKeyBase64 = other.publicKeyBase64; }],
			["issuedAt", (c) => { c.issuedAt = (c.issuedAt as number) - 1; }],
			["expiresAt", (c) => { c.expiresAt = (c.expiresAt as number) + 1; }],
			["issuer", (c) => { c.issuer = "Sahte CA"; }],
			["version", (c) => { c.version = 2; }],
		];
		for (const [name, mutate] of mutations) {
			const forged = { ...cert } as Record<string, unknown>;
			mutate(forged);
			await assert.rejects(() => verifyCanonicalCertificate(forged, options), isInvalidCert, name);
		}
	});

	it("imzanın HER bitini çevirmek reddedilir", async () => {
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

	it("başka bir kökün imzaladığı sertifika, AYNI veren adını taşısa bile reddedilir (pinleme)", async () => {
		const { body, options } = await setup();
		const attackerRoot = await generateEcdsaP256KeyPair();
		const forged = await signCanonicalCertificate(attackerRoot.privateKey, body); // issuer adı aynı
		await assert.rejects(() => verifyCanonicalCertificate(forged, options), isInvalidCert);
	});

	it("yanlış beklenen veren, rol ya da pinlenmiş kök reddedilir", async () => {
		const { cert, options } = await setup();
		const unrelated = await generateEcdsaP256KeyPair();
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, expectedIssuer: "Başka CA" }), isInvalidCert);
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, expectedRole: "client" }), isInvalidCert);
		await assert.rejects(
			() => verifyCanonicalCertificate(cert, { ...options, trustedRootPublicKeyBase64: unrelated.publicKeyBase64 }),
			isInvalidCert,
		);
		await assert.rejects(
			() => verifyCanonicalCertificate(cert, { ...options, trustedRootPublicKeyBase64: "bozuk!" }),
			isInvalidCert,
		);
	});

	it("geçerlilik süresi: sona ermiş ve henüz başlamamış sertifikalar reddedilir", async () => {
		const { cert, options } = await setup();
		await assert.doesNotReject(() => verifyCanonicalCertificate(cert, { ...options, now: cert.expiresAt }));
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, now: cert.expiresAt + 1 }), isInvalidCert);

		// saat farkı toleransı (varsayılan 5 dk) içinde kabul, dışında ret
		const withinSkew = cert.issuedAt - DEFAULT_CLOCK_SKEW_TOLERANCE_MS + 1000;
		const beyondSkew = cert.issuedAt - DEFAULT_CLOCK_SKEW_TOLERANCE_MS - 1000;
		await assert.doesNotReject(() => verifyCanonicalCertificate(cert, { ...options, now: withinSkew }));
		await assert.rejects(() => verifyCanonicalCertificate(cert, { ...options, now: beyondSkew }), isInvalidCert);
		await assert.rejects(
			() => verifyCanonicalCertificate(cert, { ...options, now: cert.issuedAt - 1, clockSkewToleranceMs: 0 }),
			isInvalidCert,
		);
	});

	it("nesne olmayan ve eksik/yanlış tipli alanlı girdiler reddedilir", async () => {
		const { cert, options } = await setup();
		for (const input of [null, undefined, "sertifika", 42, true, [], [cert]]) {
			await assert.rejects(() => verifyCanonicalCertificate(input, options), isInvalidCert);
		}
		for (const field of Object.keys(cert)) {
			const missing = { ...cert } as Record<string, unknown>;
			delete missing[field];
			await assert.rejects(() => verifyCanonicalCertificate(missing, options), isInvalidCert, `eksik ${field}`);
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
		// başlangıç >= bitiş
		await assert.rejects(
			() => verifyCanonicalCertificate({ ...cert, issuedAt: cert.expiresAt }, options),
			isInvalidCert,
		);
	});

	it("biçimsiz açık anahtar ve imza reddedilir (Base64 değil, yanlış uzunluk, eğri dışı nokta)", async () => {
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
	it("eğri dışı bir açık anahtarı sertifikaya koymayı reddeder", async () => {
		const { root, body } = await setup();
		const offCurve = Buffer.from(body.publicKeyBase64, "base64");
		offCurve[64] = (offCurve[64] as number) ^ 0xff;
		await assert.rejects(
			() => signCanonicalCertificate(root.privateKey, { ...body, publicKeyBase64: encodeBase64(offCurve) }),
			isInvalidCert,
		);
	});

	it("üretilen sertifika yalnızca belgelenen 8 alanı taşır (özel anahtar alanı yok)", async () => {
		const { cert } = await setup();
		assert.deepEqual(
			Object.keys(cert).sort(),
			["expiresAt", "issuedAt", "issuer", "publicKeyBase64", "role", "signatureBase64", "subjectId", "version"],
		);
		const asRecord: CanonicalCertificate = cert;
		assert.equal(asRecord.version, 1);
	});
});
