import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveAesKey, deriveHkdfBytes } from "../hkdf.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("HKDF-SHA256 (deriveAesKey)", () => {
	it("docs/protocol.md Vektör 1 ile birebir aynı anahtarı üretir", async () => {
		const { hkdf } = CRYPTO_TEST_VECTORS;
		const key = await deriveAesKey(
			Buffer.from(hkdf.ikmHex, "hex"),
			hkdf.saltUtf8,
			"ECDH",
		);
		assert.equal(key.length, 16);
		assert.equal(toHex(key), hkdf.expectedKeyHex);
	});

	it("aynı girdi aynı anahtarı verir (deterministik)", async () => {
		const ikm = new Uint8Array(32).fill(7);
		const a = await deriveAesKey(ikm, "client-1", "DH-2048");
		const b = await deriveAesKey(ikm, "client-1", "DH-2048");
		assert.equal(toHex(a), toHex(b));
	});

	it("farklı clientId veya yöntem farklı anahtar üretir", async () => {
		const ikm = new Uint8Array(32).fill(7);
		const base = toHex(await deriveAesKey(ikm, "client-1", "ECDH"));
		assert.notEqual(toHex(await deriveAesKey(ikm, "client-2", "ECDH")), base);
		assert.notEqual(toHex(await deriveAesKey(ikm, "client-1", "DH-2048")), base);
	});

	it("deriveHkdfBytes özel salt, info ve 32 baytlık MAC anahtarı türetir", async () => {
		const ikm = new Uint8Array(32).fill(9);
		const salt = new Uint8Array(32).fill(3);
		const encKey = await deriveHkdfBytes(ikm, salt, "kripto-v1:enc:ECDH:sess-1", 16);
		const macKey = await deriveHkdfBytes(ikm, salt, "kripto-v1:mac:ECDH:sess-1", 32);
		assert.equal(encKey.length, 16);
		assert.equal(macKey.length, 32);
		assert.notEqual(toHex(encKey), toHex(macKey.subarray(0, 16)));
	});
});
