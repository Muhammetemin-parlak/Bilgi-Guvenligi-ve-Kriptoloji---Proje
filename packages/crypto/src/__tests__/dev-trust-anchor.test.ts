import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { verifyCanonicalCertificate } from "../certificates/certificate.ts";
import {
	DEV_ROOT_CA_FINGERPRINT_HEX,
	DEV_ROOT_CA_ISSUER,
	DEV_ROOT_CA_PUBLIC_KEY_BASE64,
} from "../certificates/dev-trust-anchor.ts";
import { fingerprintPublicKeyHex, importEcdsaP256PublicKey, parseP256PublicKeyBase64 } from "../signatures/ecdsa.ts";
import { index } from "./index-exports.ts";

const certUrl = new URL("../../certs/dev-server-cert.json", import.meta.url);

describe("Pinlenmiş geliştirme Root CA (dev-trust-anchor.ts)", () => {
	it("açık anahtar, P-256 eğrisi üzerinde geçerli 65 baytlık bir noktadır", async () => {
		const raw = parseP256PublicKeyBase64(DEV_ROOT_CA_PUBLIC_KEY_BASE64);
		assert.equal(raw.length, 65);
		await assert.doesNotReject(() => importEcdsaP256PublicKey(raw));
		assert.ok(DEV_ROOT_CA_ISSUER.length > 0);
	});

	it("kayıtlı parmak izi, açık anahtarın gerçek SHA-256 parmak iziyle aynıdır", async () => {
		assert.equal(await fingerprintPublicKeyHex(DEV_ROOT_CA_PUBLIC_KEY_BASE64), DEV_ROOT_CA_FINGERPRINT_HEX);
	});

	it("repoya girecek açık sunucu sertifikası pinlenmiş kökle doğrulanır", async () => {
		const cert = JSON.parse(readFileSync(certUrl, "utf8"));
		const verified = await verifyCanonicalCertificate(cert, {
			trustedRootPublicKeyBase64: DEV_ROOT_CA_PUBLIC_KEY_BASE64,
			expectedIssuer: DEV_ROOT_CA_ISSUER,
			expectedRole: "server",
		});
		assert.equal(verified.role, "server");
		assert.equal(verified.issuer, DEV_ROOT_CA_ISSUER);
		assert.match(verified.fingerprintHex, /^[0-9a-f]{64}$/);
	});

	it("açık sertifika dosyasında özel anahtar alanı bulunmaz", () => {
		const text = readFileSync(certUrl, "utf8");
		const cert = JSON.parse(text);
		assert.deepEqual(
			Object.keys(cert).sort(),
			["expiresAt", "issuedAt", "issuer", "publicKeyBase64", "role", "signatureBase64", "subjectId", "version"],
		);
		assert.ok(!/privateKey|"d"\s*:|jwk/i.test(text));
	});

	it("paketin dışa aktarımları istemcinin içe aktardığı adları içerir", () => {
		for (const name of [
			"AES_KEY_LENGTH_BYTES",
			"bytesToHex",
			"CipherEngine",
			"DEV_ROOT_CA_ISSUER",
			"DEV_ROOT_CA_PUBLIC_KEY_BASE64",
			"KeyExchangeOrchestrator",
			"randomBytes",
			"verifyCanonicalCertificate",
			"verifyEcdsaP256Sha256Base64",
			"decodeBase64",
			"encodeBase64",
			"webCryptoSha256",
			"deriveAesKey",
			"AesDecryptError",
		]) {
			assert.ok(name in index, `@kripto/crypto '${name}' dışa aktarmıyor`);
		}
	});
});
