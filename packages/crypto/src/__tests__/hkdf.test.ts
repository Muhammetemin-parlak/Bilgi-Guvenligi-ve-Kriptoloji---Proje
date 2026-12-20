import assert from "node:assert/strict";
import { hkdfSync } from "node:crypto";
import { describe, it } from "node:test";
import { deriveAesKey, deriveHkdfBytes } from "../key-exchange/hkdf.ts";
import { TEST_SALT, testHkdfInfo, toHex } from "./test-helpers.ts";

describe("HKDF-SHA256 (deriveAesKey, nonce tuzlu)", () => {
	const ikm = new Uint8Array(32).fill(7);

	it("Node'un hkdfSync'i ile aynı 16 baytlık anahtarı üretir (salt=64 ham bayt, info=etiket)", async () => {
		const info = testHkdfInfo("ECDH");
		const mine = await deriveAesKey(ikm, TEST_SALT, info);
		const reference = new Uint8Array(hkdfSync("sha256", ikm, TEST_SALT, info, 16));
		assert.equal(mine.length, 16);
		assert.equal(toHex(mine), toHex(reference));
	});

	it("aynı girdi için aynı anahtarı verir (deterministik)", async () => {
		const a = await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("DH-2048"));
		const b = await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("DH-2048"));
		assert.equal(toHex(a), toHex(b));
	});

	it("tuzdaki, yöntemdeki veya oturum kimliğindeki her fark farklı anahtar üretir", async () => {
		const base = toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("ECDH", "client-1")));

		const otherSalt = Uint8Array.from(TEST_SALT);
		otherSalt[63] = (otherSalt[63] as number) ^ 1; // serverNonce'ın son bitini çevir
		assert.notEqual(toHex(await deriveAesKey(ikm, otherSalt, testHkdfInfo("ECDH", "client-1"))), base);

		assert.notEqual(toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("DH-2048", "client-1"))), base);
		assert.notEqual(toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("ECDH", "client-2"))), base);
	});

	it("tuz tam 64 ham bayt değilse reddeder (eski clientId tuzu ya da tek nonce kullanılamaz)", async () => {
		await assert.rejects(() => deriveAesKey(ikm, new Uint8Array(32), "kripto-v1:enc:ECDH:c"), RangeError);
		await assert.rejects(() => deriveAesKey(ikm, new Uint8Array(65), "kripto-v1:enc:ECDH:c"), RangeError);
		await assert.rejects(
			() => deriveAesKey(ikm, "client-1" as unknown as Uint8Array, "kripto-v1:enc:ECDH:c"),
			RangeError,
		);
	});

	it("boş info alanını reddeder", async () => {
		await assert.rejects(() => deriveAesKey(ikm, TEST_SALT, ""), RangeError);
	});

	it("eski 'secure-chat-v1:' etiketi artık üretilmez: yeni etiketle türetilen anahtar farklıdır", async () => {
		const legacy = toHex(await deriveHkdfBytes(ikm, TEST_SALT, "secure-chat-v1:ECDH", 16));
		const current = toHex(await deriveAesKey(ikm, TEST_SALT, testHkdfInfo("ECDH")));
		assert.notEqual(legacy, current);
	});
});

describe("deriveHkdfBytes (genel amaçlı)", () => {
	it("aynı kökten, farklı etiketle alan ayrımı yapılmış bağımsız anahtarlar türetir", async () => {
		const ikm = new Uint8Array(32).fill(9);
		const salt = new Uint8Array(32).fill(3);
		const encKey = await deriveHkdfBytes(ikm, salt, "kripto-v1:enc:ECDH:sess-1", 16);
		const otherKey = await deriveHkdfBytes(ikm, salt, "kripto-v1:mac:ECDH:sess-1", 32);
		assert.equal(encKey.length, 16);
		assert.equal(otherKey.length, 32);
		assert.notEqual(toHex(encKey), toHex(otherKey.subarray(0, 16)));
	});

	it("geçersiz çıktı uzunluğunu reddeder", async () => {
		const ikm = new Uint8Array(32);
		await assert.rejects(() => deriveHkdfBytes(ikm, "s", "i", 0), RangeError);
		await assert.rejects(() => deriveHkdfBytes(ikm, "s", "i", 255 * 32 + 1), RangeError);
		await assert.rejects(() => deriveHkdfBytes(ikm, "s", "i", 1.5), RangeError);
	});
});
