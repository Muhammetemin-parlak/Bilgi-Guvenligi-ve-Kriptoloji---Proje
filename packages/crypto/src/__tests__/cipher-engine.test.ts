import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bytesToHex, randomBytes } from "../common/bytes.ts";
import { AesDecryptError } from "../symmetric/aes-cbc.ts";
import { type AesEngineMode, CipherEngine } from "../symmetric/cipher-engine.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";

const hex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const utf8 = (s: string) => new TextEncoder().encode(s);
const toHex = (b: Uint8Array) => bytesToHex(b);

const MODES: AesEngineMode[] = ["MANUAL", "LIBRARY"];

describe("CipherEngine", () => {
	it("defaults to MANUAL and can be changed with setMode", () => {
		const engine = new CipherEngine();
		assert.equal(engine.getMode(), "MANUAL");
		engine.setMode("LIBRARY");
		assert.equal(engine.getMode(), "LIBRARY");
	});

	it("generateIv returns a different 16-byte value on each call", () => {
		const engine = new CipherEngine();
		const a = engine.generateIv();
		const b = engine.generateIv();
		assert.equal(a.length, 16);
		assert.equal(b.length, 16);
		assert.notEqual(toHex(a), toHex(b));
	});

	for (const mode of MODES) {
		it(`${mode}: correctly encrypts and decrypts protocol Vectors 2 and 3`, async () => {
			const engine = new CipherEngine(mode);
			for (const vec of [
				CRYPTO_TEST_VECTORS.aesNormalPadding,
				CRYPTO_TEST_VECTORS.aesExactBlockPadding,
			]) {
				const key = hex(vec.keyHex);
				const iv = hex(vec.ivHex);
				const cipher = await engine.encrypt(utf8(vec.plaintextUtf8), key, iv);
				assert.equal(toHex(cipher), vec.expectedCiphertextHex);
				assert.equal(
					new TextDecoder().decode(await engine.decrypt(cipher, key, iv)),
					vec.plaintextUtf8,
				);
			}
		});

		it(`${mode}: rejects invalid key and IV lengths`, async () => {
			const engine = new CipherEngine(mode);
			const key = new Uint8Array(16);
			const iv = new Uint8Array(16);
			await assert.rejects(() =>
				engine.encrypt(utf8("x"), new Uint8Array(15), iv),
			);
			await assert.rejects(() =>
				engine.encrypt(utf8("x"), key, new Uint8Array(17)),
			);
		});

		it(`${mode}: rejects invalid lengths and corrupted data with DECRYPT_FAILED (AesDecryptError)`, async () => {
			const engine = new CipherEngine(mode);
			const key = randomBytes(16);
			const iv = randomBytes(16);
			const cipher = await engine.encrypt(utf8("gizli"), key, iv);

			const isAesDecryptError = (error: unknown) =>
				error instanceof AesDecryptError && error.code === "DECRYPT_FAILED";

			// Uzunluk 16'nın katı değil
			await assert.rejects(
				() => engine.decrypt(cipher.slice(0, 15), key, iv),
				isAesDecryptError,
			);
			// Geçersiz anahtar / IV / şifreli metin uzunlukları
			await assert.rejects(
				() => engine.decrypt(new Uint8Array(16), new Uint8Array(24), iv),
				isAesDecryptError,
			);
			await assert.rejects(
				() => engine.decrypt(new Uint8Array(16), key, new Uint8Array(15)),
				isAesDecryptError,
			);
			await assert.rejects(
				() => engine.decrypt(new Uint8Array(0), key, iv),
				isAesDecryptError,
			);

			// IV'nin son baytını çevirmek, çözülen son (dolgu) baytını çevirir: 0xff ile XOR
			// dolgu değerini (1..16) her zaman geçersiz (>16) yapar.
			const badIv = Uint8Array.from(iv);
			badIv[15] = (badIv[15] as number) ^ 0xff;
			await assert.rejects(
				() => engine.decrypt(cipher, key, badIv),
				isAesDecryptError,
			);

			// Yanlış anahtar da aynı tipli hatayı vermeli.
			await assert.rejects(
				() => engine.decrypt(cipher, randomBytes(16), iv),
				isAesDecryptError,
			);
		});
	}

	it("MANUAL and LIBRARY produce the same output and decrypt each other's ciphertext (0-150 bytes)", async () => {
		const manual = new CipherEngine("MANUAL");
		const library = new CipherEngine("LIBRARY");
		for (let n = 0; n <= 150; n++) {
			const key = randomBytes(16);
			const iv = randomBytes(16);
			const plain = randomBytes(n);

			const fromManual = await manual.encrypt(plain, key, iv);
			const fromLibrary = await library.encrypt(plain, key, iv);
			assert.equal(toHex(fromManual), toHex(fromLibrary), `n=${n}`);

			assert.equal(
				toHex(await library.decrypt(fromManual, key, iv)),
				toHex(plain),
				`n=${n}`,
			);
			assert.equal(
				toHex(await manual.decrypt(fromLibrary, key, iv)),
				toHex(plain),
				`n=${n}`,
			);
		}
	});

	it("sha256 matches known WebCrypto digests for empty input, 'abc', and 1,000,000 'a' bytes", async () => {
		const engine = new CipherEngine();
		assert.equal(
			await engine.sha256(new Uint8Array(0)),
			"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
		);
		assert.equal(
			await engine.sha256(utf8("abc")),
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		);
		const millionAs = new Uint8Array(1_000_000).fill(0x61);
		assert.equal(
			await engine.sha256(millionAs),
			"cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0",
		);
	});
});
