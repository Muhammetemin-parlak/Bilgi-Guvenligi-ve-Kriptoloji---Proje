import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveAesKey } from "../hkdf.ts";
import { KyberKeyExchange } from "../kyber.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("Kyber / ML-KEM-768", () => {
	it("istemci ve sunucu aynı 32 baytlık sırrı ve aynı AES anahtarını üretir", async () => {
		const kx = new KyberKeyExchange();

		// 1. tur: sunucu açık anahtarını verir. 2. tur: istemci kapsüller.
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, null);

		assert.equal(serverSecret.length, 32);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, "client-1", kx.method);
		const clientKey = await deriveAesKey(clientSecret, "client-1", kx.method);
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("ağdaki boyutlar FIPS 203 / protokolle uyumlu (1184 B açık anahtar, 1088 B kapsül)", async () => {
		const kx = new KyberKeyExchange();
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);
		assert.equal(init.serverPublicKey.length, 1184);
		assert.equal(client.clientPayload.length, 1088);
	});

	it("her oturumda farklı sır ve farklı kapsül üretir", async () => {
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

	it("bozulmuş kapsülde hata fırlatmaz ama sunucu farklı (sahte) sır bulur — örtük ret", async () => {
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

	it("yanlış uzunlukta veriyi ve eksik açık anahtarı reddeder", async () => {
		const kx = new KyberKeyExchange();
		const init = await kx.initServer();
		await assert.rejects(kx.completeServer(new Uint8Array(1087), init.state));
		await assert.rejects(kx.clientBegin(null));
		await assert.rejects(kx.clientBegin(new Uint8Array(1183)));
	});
});
