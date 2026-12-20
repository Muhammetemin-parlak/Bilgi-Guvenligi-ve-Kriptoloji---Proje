import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes as nodeRandomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { constantTimeEqual } from "../common/bytes.ts";
import { CipherEngine } from "../symmetric/cipher-engine.ts";
import { aesGcmDecrypt, aesGcmEncrypt } from "../symmetric/aes-gcm.ts";
import { AesDecryptError } from "../symmetric/errors.ts";
import { CRYPTO_TEST_VECTORS } from "../test-vectors.ts";
import {
	webCryptoAesGcmDecrypt,
	webCryptoAesGcmEncrypt,
} from "../symmetric/webcrypto-aes.ts";
import { hex, toHex } from "./test-helpers.ts";

/** Node'un kendi AES-GCM'i: bağımsız referans (yalnızca testte kullanılır, üretim kodunda yok). */
function nodeSeal(plain: Uint8Array, key: Uint8Array, nonce: Uint8Array, aad: Uint8Array): Uint8Array {
	const cipher = createCipheriv("aes-128-gcm", key, nonce);
	cipher.setAAD(aad);
	const body = Buffer.concat([cipher.update(plain), cipher.final()]);
	return Uint8Array.from(Buffer.concat([body, cipher.getAuthTag()]));
}

function nodeOpen(sealed: Uint8Array, key: Uint8Array, nonce: Uint8Array, aad: Uint8Array): Uint8Array {
	const decipher = createDecipheriv("aes-128-gcm", key, nonce);
	decipher.setAAD(aad);
	decipher.setAuthTag(Buffer.from(sealed.subarray(sealed.length - 16)));
	return Uint8Array.from(
		Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]),
	);
}

const isDecryptFailed = (error: unknown) =>
	error instanceof AesDecryptError && error.code === "DECRYPT_FAILED";

describe("Manual AES-128-GCM — resmi test vektörleri (SP 800-38D / McGrew-Viega)", () => {
	for (const vec of CRYPTO_TEST_VECTORS.aesGcm) {
		it(`${vec.name}: şifreleme ve çözme (MANUAL)`, () => {
			const key = hex(vec.keyHex);
			const nonce = hex(vec.nonceHex);
			const aad = hex(vec.aadHex);
			const plain = hex(vec.plaintextHex);

			const sealed = aesGcmEncrypt(plain, key, nonce, aad);
			assert.equal(toHex(sealed), vec.expectedCiphertextHex + vec.expectedTagHex);
			assert.equal(toHex(aesGcmDecrypt(sealed, key, nonce, aad)), vec.plaintextHex);
		});

		it(`${vec.name}: aynı yanıt WebCrypto motorunda da çıkar (LIBRARY)`, async () => {
			const key = hex(vec.keyHex);
			const nonce = hex(vec.nonceHex);
			const aad = hex(vec.aadHex);
			const sealed = await webCryptoAesGcmEncrypt(hex(vec.plaintextHex), key, nonce, aad);
			assert.equal(toHex(sealed), vec.expectedCiphertextHex + vec.expectedTagHex);
		});
	}
});

describe("Manual AES-128-GCM — Node'un AES-GCM'i ile çapraz doğrulama", () => {
	it("rastgele anahtar/nonce/AAD/veri için bayt bayt aynı çıktıyı verir", () => {
		const sizes = [0, 1, 15, 16, 17, 31, 32, 33, 63, 64, 65, 255, 256, 1000, 4096];
		const aadSizes = [0, 1, 15, 16, 17, 40];
		for (const size of sizes) {
			for (const aadSize of aadSizes) {
				const key = nodeRandomBytes(16);
				const nonce = nodeRandomBytes(12);
				const aad = nodeRandomBytes(aadSize);
				const plain = nodeRandomBytes(size);

				const mine = aesGcmEncrypt(plain, key, nonce, aad);
				assert.equal(toHex(mine), toHex(nodeSeal(plain, key, nonce, aad)), `${size}B/${aadSize}B AAD`);
				assert.equal(toHex(nodeOpen(mine, key, nonce, aad)), toHex(plain));
				assert.equal(toHex(aesGcmDecrypt(mine, key, nonce, aad)), toHex(plain));
			}
		}
	});
});

describe("MANUAL ve LIBRARY motorları aynı girdide birebir aynı çıktıyı verir", () => {
	const sizes = [0, 1, 15, 16, 17, 255, 256, 1024, 65_536, 1_048_576];

	for (const size of sizes) {
		it(`${size} bayt: iki motor aynı, karşılıklı çözülebilir`, async () => {
			const manual = new CipherEngine("MANUAL");
			const library = new CipherEngine("LIBRARY");
			const key = nodeRandomBytes(16);
			const nonce = manual.generateNonce();
			const aad = new TextEncoder().encode(`mesaj-${size}`);
			const plain = nodeRandomBytes(size);

			const fromManual = await manual.encrypt(plain, key, nonce, aad);
			const fromLibrary = await library.encrypt(plain, key, nonce, aad);
			assert.equal(fromManual.length, size + 16);
			assert.equal(toHex(fromManual), toHex(fromLibrary));

			assert.equal(toHex(await library.decrypt(fromManual, key, nonce, aad)), toHex(plain));
			assert.equal(toHex(await manual.decrypt(fromLibrary, key, nonce, aad)), toHex(plain));
		});
	}
});

describe("GCM bütünlük: 1 bitlik bozulma bile reddedilir (DECRYPT_FAILED)", () => {
	const key = hex("feffe9928665731c6d6a8f9467308308");
	const nonce = hex("cafebabefacedbaddecaf888");
	const aad = new TextEncoder().encode("from=client-1;seq=7");
	const plain = new TextEncoder().encode("Merhaba, bu gizli bir mesajdir.");
	const sealed = aesGcmEncrypt(plain, key, nonce, aad);

	const engines = [
		{ name: "MANUAL", decrypt: async (s: Uint8Array, k: Uint8Array, n: Uint8Array, a: Uint8Array) => aesGcmDecrypt(s, k, n, a) },
		{ name: "LIBRARY", decrypt: webCryptoAesGcmDecrypt },
	];

	for (const engine of engines) {
		it(`${engine.name}: şifreli verinin ve etiketin HER bitini çevirmek reddedilir`, async () => {
			for (let byte = 0; byte < sealed.length; byte += 1) {
				for (let bit = 0; bit < 8; bit += 1) {
					const tampered = Uint8Array.from(sealed);
					tampered[byte] = (tampered[byte] as number) ^ (1 << bit);
					await assert.rejects(() => engine.decrypt(tampered, key, nonce, aad), isDecryptFailed);
				}
			}
		});

		it(`${engine.name}: AAD, nonce ve anahtardaki 1 bitlik fark reddedilir`, async () => {
			const badAad = Uint8Array.from(aad);
			badAad[0] = (badAad[0] as number) ^ 1;
			await assert.rejects(() => engine.decrypt(sealed, key, nonce, badAad), isDecryptFailed);

			const badNonce = Uint8Array.from(nonce);
			badNonce[11] = (badNonce[11] as number) ^ 1;
			await assert.rejects(() => engine.decrypt(sealed, key, badNonce, aad), isDecryptFailed);

			const badKey = Uint8Array.from(key);
			badKey[0] = (badKey[0] as number) ^ 1;
			await assert.rejects(() => engine.decrypt(sealed, badKey, nonce, aad), isDecryptFailed);

			await assert.rejects(() => engine.decrypt(sealed, key, nonce, new Uint8Array(0)), isDecryptFailed);
		});

		it(`${engine.name}: eksik/kısa girdiler ve yanlış uzunluklar DECRYPT_FAILED olur`, async () => {
			await assert.rejects(() => engine.decrypt(new Uint8Array(15), key, nonce, aad), isDecryptFailed);
			await assert.rejects(() => engine.decrypt(new Uint8Array(0), key, nonce, aad), isDecryptFailed);
			await assert.rejects(() => engine.decrypt(sealed, new Uint8Array(15), nonce, aad), isDecryptFailed);
			await assert.rejects(() => engine.decrypt(sealed, key, new Uint8Array(16), aad), isDecryptFailed);
			await assert.rejects(() => engine.decrypt(sealed.subarray(0, sealed.length - 1), key, nonce, aad), isDecryptFailed);
		});
	}

	it("hata mesajı düz metin içermez", async () => {
		const tampered = Uint8Array.from(sealed);
		tampered[0] = (tampered[0] as number) ^ 1;
		try {
			aesGcmDecrypt(tampered, key, nonce, aad);
			assert.fail("hata beklenirdi");
		} catch (error) {
			assert.ok(error instanceof AesDecryptError);
			assert.ok(!error.message.includes("Merhaba"));
		}
	});
});

describe("GCM nonce davranışı", () => {
	it("aynı nonce aynı çıktıyı, farklı nonce farklı çıktıyı verir (nonce yeniden kullanımı bu yüzden yasaktır)", () => {
		const key = nodeRandomBytes(16);
		const plain = new TextEncoder().encode("aynı mesaj");
		const aad = new Uint8Array(0);
		const a = aesGcmEncrypt(plain, key, new Uint8Array(12).fill(1), aad);
		const b = aesGcmEncrypt(plain, key, new Uint8Array(12).fill(1), aad);
		const c = aesGcmEncrypt(plain, key, new Uint8Array(12).fill(2), aad);
		assert.equal(toHex(a), toHex(b));
		assert.notEqual(toHex(a), toHex(c));
	});

	it("12 bayt dışındaki nonce'u şifrelemede reddeder", () => {
		const key = new Uint8Array(16);
		assert.throws(() => aesGcmEncrypt(new Uint8Array(1), key, new Uint8Array(16), new Uint8Array(0)));
		assert.throws(() => aesGcmEncrypt(new Uint8Array(1), key, new Uint8Array(11), new Uint8Array(0)));
	});
});

describe("constantTimeEqual", () => {
	it("eşit ve farklı dizileri doğru ayırt eder", () => {
		assert.equal(constantTimeEqual(hex("00ff10"), hex("00ff10")), true);
		assert.equal(constantTimeEqual(hex("00ff10"), hex("00ff11")), false);
		assert.equal(constantTimeEqual(hex("80ff10"), hex("00ff10")), false);
		assert.equal(constantTimeEqual(hex("00ff"), hex("00ff10")), false);
		assert.equal(constantTimeEqual(new Uint8Array(0), new Uint8Array(0)), true);
	});
});
