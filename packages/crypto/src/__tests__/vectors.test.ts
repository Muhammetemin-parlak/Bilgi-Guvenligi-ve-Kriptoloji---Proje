import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

describe("Shared crypto test vectors (reference validation)", () => {
	it("HKDF-SHA256 vector matches the reference value", () => {
		const { hkdf } = CRYPTO_TEST_VECTORS;
		const derived = Buffer.from(
			crypto.hkdfSync(
				"sha256",
				Buffer.from(hkdf.ikmHex, "hex"),
				Buffer.from(hkdf.saltUtf8, "utf8"),
				Buffer.from(hkdf.infoUtf8, "utf8"),
				hkdf.keyLengthBytes,
			),
		);
		assert.equal(derived.toString("hex"), hkdf.expectedKeyHex);
		assert.equal(derived.toString("base64"), hkdf.expectedKeyBase64);
	});

	it("AES-128-CBC + PKCS#7 normal and exact-block vectors match reference values", () => {
		for (const vec of [
			CRYPTO_TEST_VECTORS.aesNormalPadding,
			CRYPTO_TEST_VECTORS.aesExactBlockPadding,
		]) {
			const cipher = crypto.createCipheriv(
				"aes-128-cbc",
				Buffer.from(vec.keyHex, "hex"),
				Buffer.from(vec.ivHex, "hex"),
			);
			const out = Buffer.concat([
				cipher.update(vec.plaintextUtf8, "utf8"),
				cipher.final(),
			]);
			assert.equal(out.toString("hex"), vec.expectedCiphertextHex);
			assert.equal(out.toString("base64"), vec.expectedCiphertextBase64);
		}
	});
});
