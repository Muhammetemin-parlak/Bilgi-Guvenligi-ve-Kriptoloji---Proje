import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveAesKey } from "../hkdf.ts";
import { EcdhKeyExchange } from "../ecdh.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("ECDH (P-256)", () => {
	it("istemci ve sunucu aynı ham sırrı ve aynı AES anahtarını üretir", async () => {
		const kx = new EcdhKeyExchange();

		// Ağ akışı: istemci önce kendi açık değerini yollar, sunucu kendi değerini döner.
		const client = await kx.clientBegin(null);
		const init = await kx.initServer();
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, init.serverPublicKey);

		assert.equal(serverSecret.length, 32);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, "client-1", kx.method);
		const clientKey = await deriveAesKey(clientSecret, "client-1", kx.method);
		assert.equal(serverKey.length, 16);
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("ağdaki açık değerler 65 bayt ve 0x04 ile başlar", async () => {
		const kx = new EcdhKeyExchange();
		const client = await kx.clientBegin(null);
		const init = await kx.initServer();
		for (const wire of [client.clientPayload, init.serverPublicKey]) {
			assert.equal(wire.length, 65);
			assert.equal(wire[0], 0x04);
		}
	});

	it("her oturumda farklı ortak sır üretir", async () => {
		const kx = new EcdhKeyExchange();
		const secrets: string[] = [];
		for (let i = 0; i < 2; i++) {
			const client = await kx.clientBegin(null);
			const init = await kx.initServer();
			secrets.push(toHex(await kx.completeServer(client.clientPayload, init.state)));
		}
		assert.notEqual(secrets[0], secrets[1]);
	});

	it("geçersiz karşı taraf verisini reddeder", async () => {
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
