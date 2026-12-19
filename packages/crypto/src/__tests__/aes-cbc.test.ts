import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { randomBytes } from "../common/bytes.ts";
import { AesDecryptError, aesCbcDecrypt, aesCbcEncrypt, pkcs7Pad, pkcs7Unpad } from "../symmetric/aes-cbc.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

const hex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const utf8 = (s: string) => new TextEncoder().encode(s);
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("PKCS#7 padding", () => {
	it("pads 13 bytes to 16 (three 0x03 bytes), 16 bytes to 32 (sixteen 0x10 bytes), and 0 bytes to 16", () => {
		const a = pkcs7Pad(new Uint8Array(13));
		assert.equal(a.length, 16);
		assert.deepEqual([...a.slice(13)], [3, 3, 3]);

		const b = pkcs7Pad(new Uint8Array(16));
		assert.equal(b.length, 32);
		assert.deepEqual([...b.slice(16)], new Array(16).fill(16));

		assert.equal(pkcs7Pad(new Uint8Array(0)).length, 16);
	});

	it("unpadding reverses pad", () => {
		for (let n = 0; n <= 40; n++) {
			const data = randomBytes(n);
			assert.equal(toHex(pkcs7Unpad(pkcs7Pad(data))), toHex(data));
		}
	});

	it("rejects invalid padding", () => {
		const bad = new Uint8Array(16).fill(1);
		bad[15] = 0; // 0 geçersiz
		assert.throws(() => pkcs7Unpad(bad), AesDecryptError);
		bad[15] = 17; // >16 geçersiz
		assert.throws(() => pkcs7Unpad(bad), AesDecryptError);
		const mismatch = new Uint8Array(16).fill(7);
		mismatch[15] = 3; // son 3 bayt eşit değil
		assert.throws(() => pkcs7Unpad(mismatch), AesDecryptError);
		assert.throws(() => pkcs7Unpad(new Uint8Array(15)), AesDecryptError);
		assert.throws(() => pkcs7Unpad(new Uint8Array(0)), AesDecryptError);
	});
});

describe("Manual AES-128-CBC", () => {
	it("docs/protocol.md Vector 2 (13 bytes, normal padding) and Vector 3 (16 bytes, extra block)", () => {
		for (const vec of [
			CRYPTO_TEST_VECTORS.aesNormalPadding,
			CRYPTO_TEST_VECTORS.aesExactBlockPadding,
		]) {
			const key = hex(vec.keyHex);
			const iv = hex(vec.ivHex);
			const cipher = aesCbcEncrypt(utf8(vec.plaintextUtf8), key, iv);
			assert.equal(toHex(cipher), vec.expectedCiphertextHex);
			assert.equal(Buffer.from(cipher).toString("base64"), vec.expectedCiphertextBase64);
			assert.equal(new TextDecoder().decode(aesCbcDecrypt(cipher, key, iv)), vec.plaintextUtf8);
		}
	});

	it("CBC produces different ciphertext blocks for identical plaintext blocks (unlike ECB)", () => {
		const key = randomBytes(16);
		const iv = randomBytes(16);
		const block = utf8("AAAAAAAAAAAAAAAA"); // 16 bayt
		const plain = new Uint8Array(32);
		plain.set(block, 0);
		plain.set(block, 16);

		const cipher = aesCbcEncrypt(plain, key, iv);
		assert.notEqual(toHex(cipher.slice(0, 16)), toHex(cipher.slice(16, 32)));
	});

	it("the same message produces different ciphertext with different IVs", () => {
		const key = randomBytes(16);
		const plain = utf8("Merhaba Dunya");
		const a = aesCbcEncrypt(plain, key, randomBytes(16));
		const b = aesCbcEncrypt(plain, key, randomBytes(16));
		assert.notEqual(toHex(a), toHex(b));
	});

	it("rejects wrong keys, corrupted data, and invalid lengths with DECRYPT_FAILED", () => {
		const key = randomBytes(16);
		const iv = randomBytes(16);
		const cipher = aesCbcEncrypt(utf8("gizli mesaj"), key, iv);

		// Uzunluk 16'nın katı değil
		assert.throws(() => aesCbcDecrypt(cipher.slice(0, 15), key, iv), AesDecryptError);
		// Boş veri
		assert.throws(() => aesCbcDecrypt(new Uint8Array(0), key, iv), AesDecryptError);
		// Hatalı IV uzunluğu
		assert.throws(() => aesCbcDecrypt(cipher, key, new Uint8Array(15)), AesDecryptError);
		// Hatalı anahtar uzunluğu
		assert.throws(() => aesCbcDecrypt(cipher, new Uint8Array(15), iv), AesDecryptError);

		// Çok sayıda yanlış anahtarla deneme: dolgu doğrulaması neredeyse her seferinde patlar.
		let rejected = 0;
		for (let i = 0; i < 100; i++) {
			try {
				aesCbcDecrypt(cipher, randomBytes(16), iv);
			} catch (error) {
				assert.ok(error instanceof AesDecryptError);
				assert.equal(error.code, "DECRYPT_FAILED");
				rejected++;
			}
		}
		assert.ok(rejected >= 95, `100 yanlış anahtardan sadece ${rejected} tanesi reddedildi`);
	});
});
