import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { randomBytes, toBufferSource } from "../common/bytes.ts";
import { deriveAesKey } from "../key-exchange/hkdf.ts";
import { TEST_SALT, testHkdfInfo } from "./test-helpers.ts";
import { RsaKeyExchange } from "../key-exchange/rsa.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("RSA-2048 (OAEP, SHA-256)", () => {
	it("client and server derive the same 32-byte secret and AES key", async () => {
		const kx = new RsaKeyExchange();

		// 1. tur: sunucu açık anahtarını verir.
		const init = await kx.initServer();
		// 2. tur: istemci sırrı şifreleyip yollar.
		const client = await kx.clientBegin(init.serverPublicKey);
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, null);

		assert.equal(serverSecret.length, 32);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, TEST_SALT, testHkdfInfo(kx.method));
		const clientKey = await deriveAesKey(clientSecret, TEST_SALT, testHkdfInfo(kx.method));
		assert.equal(serverKey.length, 16);
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("wire data sizes match the protocol (SPKI ~294 B, encrypted secret 256 B)", async () => {
		const kx = new RsaKeyExchange();
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);
		assert.equal(init.serverPublicKey.length, 294);
		assert.equal(client.clientPayload.length, 256);
	});

	it("server decrypts ciphertext produced directly by WebCrypto RSA-OAEP SHA-256", async () => {
		const kx = new RsaKeyExchange();
		const init = await kx.initServer();

		const publicKey = await globalThis.crypto.subtle.importKey(
			"spki",
			toBufferSource(init.serverPublicKey),
			{ name: "RSA-OAEP", hash: "SHA-256" },
			false,
			["encrypt"],
		);
		const secret = randomBytes(32);
		const encrypted = new Uint8Array(
			await globalThis.crypto.subtle.encrypt(
				{ name: "RSA-OAEP" },
				publicKey,
				toBufferSource(secret),
			),
		);
		const recovered = await kx.completeServer(encrypted, init.state);
		assert.equal(toHex(recovered), toHex(secret));
	});

	it("derives a different secret and ciphertext for each session", async () => {
		const kx = new RsaKeyExchange();
		const init = await kx.initServer();
		const a = await kx.clientBegin(init.serverPublicKey);
		const b = await kx.clientBegin(init.serverPublicKey);
		assert.notEqual(toHex(a.clientPayload), toHex(b.clientPayload));
		assert.notEqual(
			toHex(await kx.clientFinish(a.state, null)),
			toHex(await kx.clientFinish(b.state, null)),
		);
	});

	it("rejects corrupted data, invalid lengths, or ciphertext encrypted with another key", async () => {
		const kx = new RsaKeyExchange();
		const init = await kx.initServer();
		const other = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);

		// Yanlış uzunluk
		await assert.rejects(kx.completeServer(new Uint8Array(255), init.state));
		// Bir bayt bozulmuş
		const tampered = new Uint8Array(client.clientPayload);
		tampered[10] ^= 0xff;
		await assert.rejects(kx.completeServer(tampered, init.state));
		// Başka sunucunun özel anahtarıyla açılmaya çalışılıyor
		await assert.rejects(kx.completeServer(client.clientPayload, other.state));
	});

	it("cannot initialize the client without the server public key", async () => {
		await assert.rejects(new RsaKeyExchange().clientBegin(null));
	});
});
