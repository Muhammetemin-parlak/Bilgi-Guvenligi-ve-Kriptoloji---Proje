import assert from "node:assert/strict";
import { hkdfSync } from "node:crypto";
import { describe, it } from "node:test";
import { deriveAesKey, deriveHkdfBytes } from "../key-exchange/hkdf.ts";
import { TEST_SALT, testHkdfInfo, toHex } from "./test-helpers.ts";

describe("HKDF-SHA256 (deriveAesKey, nonce-salted)", () => {
	const ikm = new Uint8Array(32).fill(7);

	it("matches Node hkdfSync for 16-byte key derivation (salt=64 raw bytes, info=label)", async () => {
		const info = testHkdfInfo("ECDH");
		const mine = await deriveAesKey(ikm, TEST_SALT, info);
		const reference = new Uint8Array(hkdfSync("sha256", ikm, TEST_SALT, info, 16));
		assert.equal(mine.length, 16);
		assert.equal(toHex(mine), toHex(reference));
	});

	it("is deterministic for identical inputs", async () => {
		const a = await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("DH-2048"));
		const b = await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("DH-2048"));
		assert.equal(toHex(a), toHex(b));
	});

	it("derives distinct keys for any change in salt, method, or session ID", async () => {
		const base = toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("ECDH", "client-1")));

		const otherSalt = Uint8Array.from(TEST_SALT);
		otherSalt[63] = (otherSalt[63] as number) ^ 1; // flip last bit of serverNonce
		assert.notEqual(toHex(await deriveAesKey(ikm, otherSalt, testHkdfInfo("ECDH", "client-1"))), base);

		assert.notEqual(toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("DH-2048", "client-1"))), base);
		assert.notEqual(toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("ECDH", "client-2"))), base);
	});

	it("rejects salt that is not exactly 64 raw bytes (disallows legacy clientId or single nonce)", async () => {
		await assert.rejects(() => deriveAesKey(ikm, new Uint8Array(32), "kripto-v1:enc:ECDH:c"), RangeError);
		await assert.rejects(() => deriveAesKey(ikm, new Uint8Array(65), "kripto-v1:enc:ECDH:c"), RangeError);
		await assert.rejects(
			() => deriveAesKey(ikm, "client-1" as unknown as Uint8Array, "kripto-v1:enc:ECDH:c"),
			RangeError,
		);
	});

	it("rejects empty info parameter", async () => {
		await assert.rejects(() => deriveAesKey(ikm, TEST_SALT, ""), RangeError);
	});

	it("differs from legacy 'secure-chat-v1:' info label", async () => {
		const legacy = toHex(await deriveHkdfBytes(ikm, TEST_SALT, "secure-chat-v1:ECDH", 16));
		const current = toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("ECDH")));
		assert.notEqual(legacy, current);
	});
});

describe("deriveHkdfBytes (general purpose)", () => {
	it("derives independent domain-separated keys from the same root secret", async () => {
		const ikm = new Uint8Array(32).fill(9);
		const salt = new Uint8Array(32).fill(3);
		const encKey = await deriveHkdfBytes(ikm, salt, "kripto-v1:enc:ECDH:sess-1", 16);
		const otherKey = await deriveHkdfBytes(ikm, salt, "kripto-v1:mac:ECDH:sess-1", 32);
		assert.equal(encKey.length, 16);
		assert.equal(otherKey.length, 32);
		assert.notEqual(toHex(encKey), toHex(otherKey.subarray(0, 16)));
	});

	it("rejects invalid output lengths", async () => {
		const ikm = new Uint8Array(32);
		await assert.rejects(() => deriveHkdfBytes(ikm, "s", "i", 0), RangeError);
		await assert.rejects(() => deriveHkdfBytes(ikm, "s", "i", 255 * 32 + 1), RangeError);
		await assert.rejects(() => deriveHkdfBytes(ikm, "s", "i", 1.5), RangeError);
	});
});
