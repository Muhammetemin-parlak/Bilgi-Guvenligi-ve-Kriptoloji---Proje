import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveHkdfBytes } from "../key-exchange/hkdf.ts";
import { CipherEngine } from "../symmetric/cipher-engine.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";
import { hex, toHex } from "./test-helpers.ts";

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

describe("Ortak kripto test vektörleri (referans doğrulaması)", () => {
	it("HKDF-SHA256: docs/protocol.md Vektör 1 referans değerle eşleşir", async () => {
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

	it("HKDF-SHA256: RFC 5869 Test Case 1 ile bağımsız doğrulama", async () => {
		const v = CRYPTO_TEST_VECTORS.hkdfRfc5869;
		const okm = await deriveHkdfBytes(hex(v.ikmHex), hex(v.saltHex), hex(v.infoHex), v.lengthBytes);
		assert.equal(toHex(okm), v.expectedOkmHex);
	});

	for (const mode of ["MANUAL", "LIBRARY"] as const) {
		it(`AES-128-GCM resmi vektörleri ${mode} motoruyla doğrulanır`, async () => {
			const engine = new CipherEngine(mode);
			for (const vec of CRYPTO_TEST_VECTORS.aesGcm) {
				const sealed = await engine.encrypt(
					hex(vec.plaintextHex),
					hex(vec.keyHex),
					hex(vec.nonceHex),
					hex(vec.aadHex),
				);
				assert.equal(toHex(sealed), vec.expectedCiphertextHex + vec.expectedTagHex, vec.name);
				const opened = await engine.decrypt(sealed, hex(vec.keyHex), hex(vec.nonceHex), hex(vec.aadHex));
				assert.equal(toHex(opened), vec.plaintextHex, vec.name);
			}
		});
	}
});
