import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AES_GCM_NONCE_LENGTH_BYTES } from "../common/constants.ts";
import { CipherEngine, type AesEngineMode } from "../symmetric/cipher-engine.ts";
import { AesDecryptError } from "../symmetric/errors.ts";
import { hex, toHex } from "./test-helpers.ts";

const MODES: AesEngineMode[] = ["MANUAL", "LIBRARY"];
const KEY = hex("1c567572dcec697ff57ce645d43e2333");
const AAD = new TextEncoder().encode("messageId=m1;from=client-1;to=client-2;seq=0");

const isDecryptFailed = (error: unknown) =>
	error instanceof AesDecryptError && error.code === "DECRYPT_FAILED";

describe("CipherEngine (AES-128-GCM)", () => {
	it("generateNonce produces a unique 12-byte value on every call", () => {
		const engine = new CipherEngine();
		const seen = new Set<string>();
		for (let i = 0; i < 200; i += 1) {
			const nonce = engine.generateNonce();
			assert.equal(nonce.length, AES_GCM_NONCE_LENGTH_BYTES);
			seen.add(toHex(nonce));
		}
		assert.equal(seen.size, 200);
	});

	it("defaults to MANUAL engine and supports setMode/getMode", () => {
		const engine = new CipherEngine();
		assert.equal(engine.getMode(), "MANUAL");
		engine.setMode("LIBRARY");
		assert.equal(engine.getMode(), "LIBRARY");
	});

	for (const mode of MODES) {
		it(`${mode}: encrypt/decrypt round-trip and output length (plaintext + 16-byte tag)`, async () => {
			const engine = new CipherEngine(mode);
			const nonce = engine.generateNonce();
			for (const text of ["", "a", "Hello World", "0123456789abcdef", "ğüşiöçĞÜŞİÖÇ ".repeat(50)]) {
				const plain = new TextEncoder().encode(text);
				const sealed = await engine.encrypt(plain, KEY, nonce, AAD);
				assert.equal(sealed.length, plain.length + 16);
				assert.equal(toHex(await engine.decrypt(sealed, KEY, nonce, AAD)), toHex(plain));
			}
		});

		it(`${mode}: fails with DECRYPT_FAILED when AAD differs`, async () => {
			const engine = new CipherEngine(mode);
			const nonce = engine.generateNonce();
			const sealed = await engine.encrypt(new TextEncoder().encode("secret"), KEY, nonce, AAD);
			const otherAad = new TextEncoder().encode("messageId=m1;from=client-1;to=client-2;seq=1");
			await assert.rejects(() => engine.decrypt(sealed, KEY, nonce, otherAad), isDecryptFailed);
		});

		it(`${mode}: rejects invalid key or nonce lengths during encryption`, async () => {
			const engine = new CipherEngine(mode);
			const nonce = engine.generateNonce();
			await assert.rejects(() => engine.encrypt(new Uint8Array(1), new Uint8Array(15), nonce, AAD));
			await assert.rejects(() => engine.encrypt(new Uint8Array(1), KEY, new Uint8Array(16), AAD));
		});
	}

	it("per-call mode override (5th argument) overrides instance mode and produces identical outputs", async () => {
		const engine = new CipherEngine("MANUAL");
		const nonce = engine.generateNonce();
		const plain = new TextEncoder().encode("both engines produce identical output");
		const viaManual = await engine.encrypt(plain, KEY, nonce, AAD, "MANUAL");
		const viaLibrary = await engine.encrypt(plain, KEY, nonce, AAD, "LIBRARY");
		assert.equal(toHex(viaManual), toHex(viaLibrary));
		assert.equal(toHex(await engine.decrypt(viaLibrary, KEY, nonce, AAD, "MANUAL")), toHex(plain));
		assert.equal(toHex(await engine.decrypt(viaManual, KEY, nonce, AAD, "LIBRARY")), toHex(plain));
	});

	it("throws RangeError for unknown engine modes instead of silently falling back to LIBRARY", async () => {
		// `undefined` is omitted intentionally: the default parameter applies a valid engine.
		const bogus = ["manual", "library", "AUTO", "", null, 1] as unknown as AesEngineMode[];
		const engine = new CipherEngine("MANUAL");
		const nonce = engine.generateNonce();
		const sealed = await engine.encrypt(new Uint8Array(4), KEY, nonce, AAD);

		for (const mode of bogus) {
			assert.throws(() => new CipherEngine(mode), RangeError);
			assert.throws(() => engine.setMode(mode), RangeError);
			await assert.rejects(() => engine.encrypt(new Uint8Array(4), KEY, nonce, AAD, mode), RangeError);
			await assert.rejects(() => engine.decrypt(sealed, KEY, nonce, AAD, mode), RangeError);
		}
		// A failed setMode must not alter the previous mode.
		assert.equal(engine.getMode(), "MANUAL");
	});

	it("sha256 matches known test vectors (FIPS 180-4: 'abc' and empty)", async () => {
		const digest = await new CipherEngine().sha256(new TextEncoder().encode("abc"));
		assert.equal(digest, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
		assert.equal(
			await new CipherEngine().sha256(new Uint8Array(0)),
			"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
		);
	});
});
