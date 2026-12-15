import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { AesDecryptError } from "../aes-cbc.ts";
import { type AesEngineMode, CipherEngine } from "../cipher-engine.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

const hex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const utf8 = (s: string) => new TextEncoder().encode(s);
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

const MODES: AesEngineMode[] = ["MANUAL", "LIBRARY"];

describe("CipherEngine", () => {
	it("varsayılan mod MANUAL'dır ve setMode ile değiştirilebilir", () => {
		const engine = new CipherEngine();
		assert.equal(engine.getMode(), "MANUAL");
		engine.setMode("LIBRARY");
		assert.equal(engine.getMode(), "LIBRARY");
	});

	it("generateIv her çağrıda farklı 16 bayt üretir", () => {
		const engine = new CipherEngine();
		const a = engine.generateIv();
		const b = engine.generateIv();
		assert.equal(a.length, 16);
		assert.equal(b.length, 16);
		assert.notEqual(toHex(a), toHex(b));
	});

	for (const mode of MODES) {
		it(`${mode}: protokol Vektör 2 ve 3'ü doğru şifreler ve çözer`, () => {
			const engine = new CipherEngine(mode);
			for (const vec of [
				CRYPTO_TEST_VECTORS.aesNormalPadding,
				CRYPTO_TEST_VECTORS.aesExactBlockPadding,
			]) {
				const key = hex(vec.keyHex);
				const iv = hex(vec.ivHex);
				const cipher = engine.encrypt(utf8(vec.plaintextUtf8), key, iv);
				assert.equal(toHex(cipher), vec.expectedCiphertextHex);
				assert.equal(new TextDecoder().decode(engine.decrypt(cipher, key, iv)), vec.plaintextUtf8);
			}
		});

		it(`${mode}: geçersiz anahtar ve IV uzunluğunu reddeder`, () => {
			const engine = new CipherEngine(mode);
			const key = new Uint8Array(16);
			const iv = new Uint8Array(16);
			assert.throws(() => engine.encrypt(utf8("x"), new Uint8Array(15), iv));
			assert.throws(() => engine.encrypt(utf8("x"), key, new Uint8Array(17)));
			assert.throws(() => engine.decrypt(new Uint8Array(16), new Uint8Array(24), iv));
		});

		it(`${mode}: bozulmuş veri DECRYPT_FAILED (AesDecryptError) ile reddedilir`, () => {
			const engine = new CipherEngine(mode);
			const key = crypto.randomBytes(16);
			const iv = crypto.randomBytes(16);
			const cipher = engine.encrypt(utf8("gizli"), key, iv); // tek blok

			// Uzunluk 16'nın katı değil
			assert.throws(() => engine.decrypt(cipher.slice(0, 15), key, iv), AesDecryptError);

			// IV'nin son baytını çevirmek, çözülen son (dolgu) baytını çevirir: 0xff ile XOR
			// dolgu değerini (1..16) her zaman geçersiz (>16) yapar.
			const badIv = Uint8Array.from(iv);
			badIv[15] = (badIv[15] as number) ^ 0xff;
			assert.throws(() => engine.decrypt(cipher, key, badIv), AesDecryptError);
		});
	}

	it("MANUAL ve LIBRARY aynı çıktıyı üretir ve birbirinin şifresini çözer (0-150 bayt)", () => {
		const manual = new CipherEngine("MANUAL");
		const library = new CipherEngine("LIBRARY");
		for (let n = 0; n <= 150; n++) {
			const key = crypto.randomBytes(16);
			const iv = crypto.randomBytes(16);
			const plain = crypto.randomBytes(n);

			const fromManual = manual.encrypt(plain, key, iv);
			const fromLibrary = library.encrypt(plain, key, iv);
			assert.equal(toHex(fromManual), toHex(fromLibrary), `n=${n}`);

			assert.equal(toHex(library.decrypt(fromManual, key, iv)), plain.toString("hex"), `n=${n}`);
			assert.equal(toHex(manual.decrypt(fromLibrary, key, iv)), plain.toString("hex"), `n=${n}`);
		}
	});

	it("sha256 bilinen değerleri verir (boş girdi ve 'abc')", () => {
		const engine = new CipherEngine();
		assert.equal(
			engine.sha256(new Uint8Array(0)),
			"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
		);
		assert.equal(
			engine.sha256(utf8("abc")),
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		);
	});

	it("sha256 Node'un kendi hesabıyla büyük veride de aynıdır", () => {
		const engine = new CipherEngine();
		const data = crypto.randomBytes(200_000);
		assert.equal(engine.sha256(data), crypto.createHash("sha256").update(data).digest("hex"));
	});

	for (const mode of MODES) {
		it(`${mode} (async/WebCrypto): protokol Vektör 2 ve 3'ü doğru şifreler ve çözer`, async () => {
			const engine = new CipherEngine(mode);
			for (const vec of [
				CRYPTO_TEST_VECTORS.aesNormalPadding,
				CRYPTO_TEST_VECTORS.aesExactBlockPadding,
			]) {
				const key = hex(vec.keyHex);
				const iv = hex(vec.ivHex);
				const cipher = await engine.encryptAsync(utf8(vec.plaintextUtf8), key, iv);
				assert.equal(toHex(cipher), vec.expectedCiphertextHex);
				assert.equal(
					new TextDecoder().decode(await engine.decryptAsync(cipher, key, iv)),
					vec.plaintextUtf8,
				);
			}
		});

		it(`${mode} (async/WebCrypto): geçersiz uzunluk ve bozulmuş veriyi reddeder`, async () => {
			const engine = new CipherEngine(mode);
			const key = crypto.randomBytes(16);
			const iv = crypto.randomBytes(16);
			const cipher = await engine.encryptAsync(utf8("gizli"), key, iv);

			await assert.rejects(() => engine.encryptAsync(utf8("x"), new Uint8Array(15), iv));
			await assert.rejects(() => engine.encryptAsync(utf8("x"), key, new Uint8Array(17)));
			await assert.rejects(() => engine.decryptAsync(cipher.slice(0, 15), key, iv), AesDecryptError);

			const badIv = Uint8Array.from(iv);
			badIv[15] = (badIv[15] as number) ^ 0xff;
			await assert.rejects(() => engine.decryptAsync(cipher, key, badIv), AesDecryptError);
		});
	}

	it("async MANUAL ve LIBRARY (WebCrypto) aynı çıktıyı üretir ve çapraz çözülür (0-150 bayt)", async () => {
		const manual = new CipherEngine("MANUAL");
		const library = new CipherEngine("LIBRARY");
		for (let n = 0; n <= 150; n++) {
			const key = crypto.randomBytes(16);
			const iv = crypto.randomBytes(16);
			const plain = crypto.randomBytes(n);

			const fromManual = await manual.encryptAsync(plain, key, iv);
			const fromLibrary = await library.encryptAsync(plain, key, iv);
			assert.equal(toHex(fromManual), toHex(fromLibrary), `n=${n}`);

			assert.equal(toHex(await library.decryptAsync(fromManual, key, iv)), plain.toString("hex"), `n=${n}`);
			assert.equal(toHex(await manual.decryptAsync(fromLibrary, key, iv)), plain.toString("hex"), `n=${n}`);
		}
	});

	it("sha256Async WebCrypto ile boş girdi, 'abc' ve büyük veride aynı özeti üretir", async () => {
		const engine = new CipherEngine("LIBRARY");
		assert.equal(
			await engine.sha256Async(new Uint8Array(0)),
			"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
		);
		assert.equal(
			await engine.sha256Async(utf8("abc")),
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		);
		const data = crypto.randomBytes(200_000);
		assert.equal(
			await engine.sha256Async(data),
			crypto.createHash("sha256").update(data).digest("hex"),
		);
	});
});
