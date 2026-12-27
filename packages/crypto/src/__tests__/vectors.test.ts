import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { concatBytes, encodeBase64 } from "../common/bytes.ts";
import { deriveAesKey, deriveHkdfBytes } from "../key-exchange/hkdf.ts";
import { CipherEngine } from "../symmetric/cipher-engine.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";
import { hex, toHex } from "./test-helpers.ts";

describe("Shared cryptographic test vectors (reference verification)", () => {
	it("HKDF-SHA256: matches docs/protocol.md Vector 1 reference value", async () => {
		const { hkdf } = CRYPTO_TEST_VECTORS;
		const salt = concatBytes(hex(hkdf.clientNonceHex), hex(hkdf.serverNonceHex));
		const derived = await deriveAesKey(hex(hkdf.ikmHex), salt, hkdf.infoUtf8);
		assert.equal(derived.length, hkdf.keyLengthBytes);
		assert.equal(toHex(derived), hkdf.expectedKeyHex);
		assert.equal(encodeBase64(derived), hkdf.expectedKeyBase64);
	});

	it("HKDF-SHA256: independent verification with RFC 5869 Test Case 1", async () => {
		const v = CRYPTO_TEST_VECTORS.hkdfRfc5869;
		const okm = await deriveHkdfBytes(hex(v.ikmHex), hex(v.saltHex), hex(v.infoHex), v.lengthBytes);
		assert.equal(toHex(okm), v.expectedOkmHex);
	});

	for (const mode of ["MANUAL", "LIBRARY"] as const) {
		it(`verifies official AES-128-GCM vectors with ${mode} engine`, async () => {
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
