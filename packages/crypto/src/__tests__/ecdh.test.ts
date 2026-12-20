import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveAesKey } from "../key-exchange/hkdf.ts";
import { TEST_SALT, testHkdfInfo } from "./test-helpers.ts";
import { EcdhKeyExchange } from "../key-exchange/ecdh.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("ECDH (P-256)", () => {
	it("client and server derive the same raw secret and AES key", async () => {
		const kx = new EcdhKeyExchange();

		// Ağ akışı: istemci önce kendi açık değerini yollar, sunucu kendi değerini döner.
		const client = await kx.clientBegin(null);
		const init = await kx.initServer();
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, init.serverPublicKey);

		assert.equal(serverSecret.length, 32);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, TEST_SALT, testHkdfInfo(kx.method));
		const clientKey = await deriveAesKey(clientSecret, TEST_SALT, testHkdfInfo(kx.method));
		assert.equal(serverKey.length, 16);
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("wire public values are 65 bytes and start with 0x04", async () => {
		const kx = new EcdhKeyExchange();
		const client = await kx.clientBegin(null);
		const init = await kx.initServer();
		for (const wire of [client.clientPayload, init.serverPublicKey]) {
			assert.equal(wire.length, 65);
			assert.equal(wire[0], 0x04);
		}
	});

	it("derives a different shared secret for each session", async () => {
		const kx = new EcdhKeyExchange();
		const secrets: string[] = [];
		for (let i = 0; i < 2; i++) {
			const client = await kx.clientBegin(null);
			const init = await kx.initServer();
			secrets.push(toHex(await kx.completeServer(client.clientPayload, init.state)));
		}
		assert.notEqual(secrets[0], secrets[1]);
	});

	it("rejects invalid peer data", async () => {
		const kx = new EcdhKeyExchange();
		const init = await kx.initServer();

		// Yanlış uzunluk
		await assert.rejects(kx.completeServer(new Uint8Array(64), init.state));
		// Doğru uzunluk ama eğri üzerinde olmayan nokta
		const offCurve = new Uint8Array(65);
		offCurve[0] = 0x04;
		offCurve[64] = 1;
		await assert.rejects(kx.completeServer(offCurve, init.state));
	});
});
