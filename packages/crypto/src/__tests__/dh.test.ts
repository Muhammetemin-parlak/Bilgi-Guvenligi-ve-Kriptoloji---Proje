import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { bigIntToBytes, bytesToBigInt, modPow } from "../bytes.ts";
import { DH_PRIME_HEX, DhKeyExchange } from "../dh.ts";
import { deriveAesKey } from "../hkdf.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("DH-2048 (RFC 3526 Group 14)", () => {
	it("gömülü asal sayı Node'un modp14 grubuyla birebir aynı", () => {
		const nodeGroup = crypto.getDiffieHellman("modp14");
		assert.equal(DH_PRIME_HEX, nodeGroup.getPrime().toString("hex"));
		assert.equal(nodeGroup.getGenerator().toString("hex"), "02");
		assert.equal(BigInt(`0x${DH_PRIME_HEX}`).toString(2).length, 2048);
	});

	it("istemci ve sunucu aynı 256 baytlık ham sırrı ve aynı AES anahtarını üretir", async () => {
		const kx = new DhKeyExchange();

		const client = await kx.clientBegin(null);
		const init = await kx.initServer();
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, init.serverPublicKey);

		assert.equal(serverSecret.length, 256);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, "client-1", kx.method);
		const clientKey = await deriveAesKey(clientSecret, "client-1", kx.method);
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("ağdaki açık değerler her zaman tam 256 bayt", async () => {
		const kx = new DhKeyExchange();
		for (let i = 0; i < 5; i++) {
			const client = await kx.clientBegin(null);
			const init = await kx.initServer();
			assert.equal(client.clientPayload.length, 256);
			assert.equal(init.serverPublicKey.length, 256);
		}
	});

	it("Node'un kendi DH uygulamasıyla aynı ortak sırrı hesaplar (çapraz doğrulama)", async () => {
		const kx = new DhKeyExchange();
		const nodeDh = crypto.getDiffieHellman("modp14");
		nodeDh.generateKeys();

		const client = await kx.clientBegin(null);
		const ours = await kx.clientFinish(client.state, nodeDh.getPublicKey());
		const theirs = nodeDh.computeSecret(Buffer.from(client.clientPayload));

		// Node baştaki sıfır baytları kırpmaz (modp grubunda sabit uzunluk); yine de güvenli karşılaştırma:
		assert.equal(bytesToBigInt(ours), bytesToBigInt(theirs));
	});

	it("geçersiz açık değerleri reddeder (0, 1, p-1, yanlış uzunluk)", async () => {
		const kx = new DhKeyExchange();
		const init = await kx.initServer();
		const p = BigInt(`0x${DH_PRIME_HEX}`);

		for (const bad of [0n, 1n, p - 1n]) {
			await assert.rejects(kx.completeServer(bigIntToBytes(bad, 256), init.state));
		}
		await assert.rejects(kx.completeServer(new Uint8Array(255), init.state));
	});
});

describe("bytes yardımcıları", () => {
	it("bigIntToBytes / bytesToBigInt çift yönlü çalışır ve solu sıfırla doldurur", () => {
		const bytes = bigIntToBytes(0x0102n, 4);
		assert.deepEqual([...bytes], [0, 0, 1, 2]);
		assert.equal(bytesToBigInt(bytes), 0x0102n);
		assert.throws(() => bigIntToBytes(0x1ffn, 1));
	});

	it("modPow bilinen değerleri doğru hesaplar", () => {
		assert.equal(modPow(4n, 13n, 497n), 445n);
		assert.equal(modPow(2n, 0n, 13n), 1n);
	});
});
