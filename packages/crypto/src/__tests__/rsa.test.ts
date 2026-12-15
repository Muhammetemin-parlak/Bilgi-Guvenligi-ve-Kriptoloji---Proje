import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { deriveAesKey } from "../hkdf.ts";
import { RsaKeyExchange } from "../rsa.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("RSA-2048 (OAEP, SHA-256)", () => {
	it("istemci ve sunucu aynı 32 baytlık sırrı ve aynı AES anahtarını üretir", async () => {
		const kx = new RsaKeyExchange();

		// 1. tur: sunucu açık anahtarını verir.
		const init = await kx.initServer();
		// 2. tur: istemci sırrı şifreleyip yollar.
		const client = await kx.clientBegin(init.serverPublicKey);
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, null);

		assert.equal(serverSecret.length, 32);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, "client-1", kx.method);
		const clientKey = await deriveAesKey(clientSecret, "client-1", kx.method);
		assert.equal(serverKey.length, 16);
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("ağdaki veri boyutları protokolle uyumlu (SPKI ~294 B, şifreli sır 256 B)", async () => {
		const kx = new RsaKeyExchange();
		const init = await kx.initServer();
		const client = await kx.clientBegin(init.serverPublicKey);
		assert.equal(init.serverPublicKey.length, 294);
		assert.equal(client.clientPayload.length, 256);
	});

	it("Node'un kendi RSA-OAEP(SHA-256) uygulamasıyla uyumlu (çapraz doğrulama)", async () => {
		const kx = new RsaKeyExchange();
		const init = await kx.initServer();

		// Node, sunucunun SPKI açık anahtarıyla şifreler; bizim sunucu kodu çözebilmeli.
		const nodePublicKey = crypto.createPublicKey({
			key: Buffer.from(init.serverPublicKey),
			format: "der",
			type: "spki",
		});
		const secret = crypto.randomBytes(32);
		const encrypted = crypto.publicEncrypt(
			{
				key: nodePublicKey,
				padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
				oaepHash: "sha256",
			},
			secret,
		);
		const recovered = await kx.completeServer(encrypted, init.state);
		assert.equal(toHex(recovered), secret.toString("hex"));
	});

	it("her oturumda farklı sır ve farklı şifreli veri üretir", async () => {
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

	it("bozulmuş, yanlış uzunlukta veya başka anahtarla şifrelenmiş veriyi reddeder", async () => {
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

	it("sunucu açık anahtarı olmadan istemci başlatılamaz", async () => {
		await assert.rejects(new RsaKeyExchange().clientBegin(null));
	});
});
