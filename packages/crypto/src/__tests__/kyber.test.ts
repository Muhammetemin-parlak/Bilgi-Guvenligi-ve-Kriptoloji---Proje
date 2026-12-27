import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveAesKey } from "../key-exchange/hkdf.ts";
import { TEST_SALT, testHkdfInfo } from "./test-helpers.ts";
import { KyberKeyExchange } from "../key-exchange/kyber.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("Kyber / ML-KEM-768", () => {
	it("client and server derive the same 32-byte secret and AES key", async () => {
		const kx = new KyberKeyExchange();

		// 1. tur: sunucu açık anahtarını verir. 2. tur: istemci kapsüller.
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, null);

		assert.equal(serverSecret.length, 32);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, TEST_SALT, testHkdfInfo(kx.method));
		const clientKey = await deriveAesKey(clientSecret, TEST_SALT, testHkdfInfo(kx.method));
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("wire sizes match FIPS 203 and the protocol (1184 B public key, 1088 B ciphertext)", async () => {
		const kx = new KyberKeyExchange();
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);
		assert.equal(init.serverPublicKey.length, 1184);
		assert.equal(client.clientPayload.length, 1088);
	});

	it("derives a different secret and ciphertext for each session", async () => {
		const kx = new KyberKeyExchange();
		const init = await kx.initServer();
		const a = await kx.clientBegin(init.serverPublicKey);
		const b = await kx.clientBegin(init.serverPublicKey);
		assert.notEqual(toHex(a.clientPayload), toHex(b.clientPayload));
		assert.notEqual(
			toHex(await kx.clientFinish(a.state, null)),
			toHex(await kx.clientFinish(b.state, null)),
		);
	});

	it("does not throw for a corrupted ciphertext but derives a different (fake) server secret (implicit rejection)", async () => {
		const kx = new KyberKeyExchange();
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);

		const tampered = new Uint8Array(client.clientPayload);
		tampered[100] ^= 0xff;
		const serverSecret = await kx.completeServer(tampered, init.state);
		const clientSecret = await kx.clientFinish(client.state, null);

		assert.equal(serverSecret.length, 32);
		assert.notEqual(toHex(serverSecret), toHex(clientSecret));
	});

	it("rejects data with an invalid length and a missing public key", async () => {
		const kx = new KyberKeyExchange();
		const init = await kx.initServer();
		await assert.rejects(kx.completeServer(new Uint8Array(1087), init.state));
		await assert.rejects(kx.clientBegin(null));
		await assert.rejects(kx.clientBegin(new Uint8Array(1183)));
	});
});
