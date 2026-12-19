import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveHkdfBytes } from "../key-exchange/hkdf.ts";
import { webCryptoAesCbcEncrypt } from "../symmetric/webcrypto-aes.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

const hex = (value: string) => Uint8Array.from(Buffer.from(value, "hex"));
const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

describe("Shared crypto test vectors (reference validation)", () => {
	it("HKDF-SHA256 vector matches the reference value", async () => {
		const { hkdf } = CRYPTO_TEST_VECTORS;
		const derived = await deriveHkdfBytes(
			hex(hkdf.ikmHex),
			new TextEncoder().encode(hkdf.saltUtf8),
			new TextEncoder().encode(hkdf.infoUtf8),
			hkdf.keyLengthBytes,
		);
		assert.equal(toHex(derived), hkdf.expectedKeyHex);
		assert.equal(toBase64(derived), hkdf.expectedKeyBase64);
	});

	it("AES-128-CBC + PKCS#7 normal and exact-block vectors match reference values", async () => {
		for (const vec of [
			CRYPTO_TEST_VECTORS.aesNormalPadding,
			CRYPTO_TEST_VECTORS.aesExactBlockPadding,
		]) {
			const out = await webCryptoAesCbcEncrypt(
				new TextEncoder().encode(vec.plaintextUtf8),
				hex(vec.keyHex),
				hex(vec.ivHex),
			);
			assert.equal(toHex(out), vec.expectedCiphertextHex);
			assert.equal(toBase64(out), vec.expectedCiphertextBase64);
		}
	});
});
