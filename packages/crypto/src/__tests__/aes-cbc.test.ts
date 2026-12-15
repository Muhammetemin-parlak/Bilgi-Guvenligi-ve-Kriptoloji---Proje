import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { AesDecryptError, aesCbcDecrypt, aesCbcEncrypt, pkcs7Pad, pkcs7Unpad } from "../aes-cbc.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

const hex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const utf8 = (s: string) => new TextEncoder().encode(s);
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("PKCS#7 dolgusu", () => {
	it("13 bayt -> 16 bayt (3 adet 0x03), 16 bayt -> 32 bayt (16 adet 0x10), 0 bayt -> 16 bayt", () => {
		const a = pkcs7Pad(new Uint8Array(13));
		assert.equal(a.length, 16);
		assert.deepEqual([...a.slice(13)], [3, 3, 3]);

		const b = pkcs7Pad(new Uint8Array(16));
		assert.equal(b.length, 32);
		assert.deepEqual([...b.slice(16)], new Array(16).fill(16));

		assert.equal(pkcs7Pad(new Uint8Array(0)).length, 16);
	});

	it("dolgu kaldırma pad'in tersidir", () => {
		for (let n = 0; n <= 40; n++) {
			const data = crypto.randomBytes(n);
			assert.equal(toHex(pkcs7Unpad(pkcs7Pad(data))), data.toString("hex"));
		}
	});

	it("geçersiz dolguyu reddeder", () => {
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

describe("Manuel AES-128-CBC", () => {
	it("docs/protocol.md Vektör 2 (13 bayt, normal dolgu) ve Vektör 3 (16 bayt, ek blok)", () => {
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

	it("Node'un hazır AES-128-CBC'siyle çapraz uyumlu: 0-200 bayt, iki yönde", () => {
		for (let n = 0; n <= 200; n++) {
			const key = crypto.randomBytes(16);
			const iv = crypto.randomBytes(16);
			const plain = crypto.randomBytes(n);

			// Manuel şifrele -> kütüphane çöz
			const manualCipher = aesCbcEncrypt(plain, key, iv);
			const decipher = crypto.createDecipheriv("aes-128-cbc", key, iv);
			const viaLibrary = Buffer.concat([decipher.update(manualCipher), decipher.final()]);
			assert.equal(viaLibrary.toString("hex"), plain.toString("hex"), `n=${n}`);

			// Kütüphane şifrele -> manuel çöz
			const cipher = crypto.createCipheriv("aes-128-cbc", key, iv);
			const libraryCipher = Buffer.concat([cipher.update(plain), cipher.final()]);
			assert.equal(toHex(manualCipher), libraryCipher.toString("hex"), `n=${n}`);
			assert.equal(toHex(aesCbcDecrypt(libraryCipher, key, iv)), plain.toString("hex"), `n=${n}`);
		}
	});

	it("CBC: aynı iki açık metin bloğu farklı şifreli bloklar üretir (ECB'den farkı)", () => {
		const key = crypto.randomBytes(16);
		const iv = crypto.randomBytes(16);
		const block = utf8("AAAAAAAAAAAAAAAA"); // 16 bayt
		const plain = new Uint8Array(32);
		plain.set(block, 0);
		plain.set(block, 16);

		const cipher = aesCbcEncrypt(plain, key, iv);
		assert.notEqual(toHex(cipher.slice(0, 16)), toHex(cipher.slice(16, 32)));
	});

	it("aynı mesaj farklı IV ile farklı şifreli metin üretir", () => {
		const key = crypto.randomBytes(16);
		const plain = utf8("Merhaba Dunya");
		const a = aesCbcEncrypt(plain, key, crypto.randomBytes(16));
		const b = aesCbcEncrypt(plain, key, crypto.randomBytes(16));
		assert.notEqual(toHex(a), toHex(b));
	});

	it("yanlış anahtar, bozulmuş veri ve hatalı uzunluk DECRYPT_FAILED ile reddedilir", () => {
		const key = crypto.randomBytes(16);
		const iv = crypto.randomBytes(16);
		const cipher = aesCbcEncrypt(utf8("gizli mesaj"), key, iv);

		// Uzunluk 16'nın katı değil
		assert.throws(() => aesCbcDecrypt(cipher.slice(0, 15), key, iv), AesDecryptError);
		// Boş veri
		assert.throws(() => aesCbcDecrypt(new Uint8Array(0), key, iv), AesDecryptError);
		// Hatalı IV uzunluğu
		assert.throws(() => aesCbcDecrypt(cipher, key, new Uint8Array(15)));

		// Çok sayıda yanlış anahtarla deneme: dolgu doğrulaması neredeyse her seferinde patlar.
		let rejected = 0;
		for (let i = 0; i < 100; i++) {
			try {
				aesCbcDecrypt(cipher, crypto.randomBytes(16), iv);
			} catch (error) {
				assert.ok(error instanceof AesDecryptError);
				assert.equal(error.code, "DECRYPT_FAILED");
				rejected++;
			}
		}
		assert.ok(rejected >= 95, `100 yanlış anahtardan sadece ${rejected} tanesi reddedildi`);
	});
});
