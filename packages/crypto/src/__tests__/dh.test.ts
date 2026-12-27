import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bigIntToBytes, bytesToBigInt, modPow } from "../common/bytes.ts";
import { DH_PRIME_HEX, DhKeyExchange } from "../key-exchange/dh.ts";
import { deriveAesKey } from "../key-exchange/hkdf.ts";
import { TEST_SALT, testHkdfInfo } from "./test-helpers.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/** RFC 3526 §3 — 2048-bit MODP Group 14 prime in grouped notation. */
const RFC3526_GROUP14_HEX = [
	"FFFFFFFF FFFFFFFF C90FDAA2 2168C234 C4C6628B 80DC1CD1",
	"29024E08 8A67CC74 020BBEA6 3B139B22 514A0879 8E3404DD",
	"EF9519B3 CD3A431B 302B0A6D F25F1437 4FE1356D 6D51C245",
	"E485B576 625E7EC6 F44C42E9 A637ED6B 0BFF5CB6 F406B7ED",
	"EE386BFB 5A899FA5 AE9F2411 7C4B1FE6 49286651 ECE45B3D",
	"C2007CB8 A163BF05 98DA4836 1C55D39A 69163FA8 FD24CF5F",
	"83655D23 DCA3AD96 1C62F356 208552BB 9ED52907 7096966D",
	"670C354E 4ABC9804 F1746C08 CA18217C 32905E46 2E36CE3B",
	"E39E772C 180E8603 9B2783A2 EC07A28F B5C55DF0 6F4C52C9",
	"DE2BCBF6 95581718 3995497C EA956AE5 15D22618 98FA0510",
	"15728E5A 8AACAA68 FFFFFFFF FFFFFFFF",
]
	.join("")
	.replace(/\s+/g, "")
	.toLowerCase();

describe("DH-2048 (RFC 3526 Group 14)", () => {
	it("embedded prime matches RFC 3526 Group 14 and is 2048-bit", () => {
		assert.equal(DH_PRIME_HEX, RFC3526_GROUP14_HEX);
		assert.equal(BigInt(`0x${DH_PRIME_HEX}`).toString(2).length, 2048);
	});

	it("client and server derive the same 256-byte raw secret and AES key", async () => {
		const kx = new DhKeyExchange();

		const client = await kx.clientBegin(null);
		const init = await kx.initServer();
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		const clientSecret = await kx.clientFinish(client.state, init.serverPublicKey);

		assert.equal(serverSecret.length, 256);
		assert.equal(toHex(serverSecret), toHex(clientSecret));

		const serverKey = await deriveAesKey(serverSecret, TEST_SALT, testHkdfInfo(kx.method));
		const clientKey = await deriveAesKey(clientSecret, TEST_SALT, testHkdfInfo(kx.method));
		assert.equal(toHex(serverKey), toHex(clientKey));
	});

	it("wire public values are always exactly 256 bytes", async () => {
		const kx = new DhKeyExchange();
		for (let i = 0; i < 5; i++) {
			const client = await kx.clientBegin(null);
			const init = await kx.initServer();
			assert.equal(client.clientPayload.length, 256);
			assert.equal(init.serverPublicKey.length, 256);
		}
	});

	it("computes a 256-byte shared secret inside the valid subgroup range", async () => {
		const kx = new DhKeyExchange();
		const p = BigInt(`0x${DH_PRIME_HEX}`);
		const client = await kx.clientBegin(null);
		const init = await kx.initServer();

		const serverPub = bytesToBigInt(init.serverPublicKey);
		assert.ok(serverPub > 1n && serverPub < p - 1n);
		const clientSecret = await kx.clientFinish(client.state, init.serverPublicKey);
		const serverSecret = await kx.completeServer(client.clientPayload, init.state);
		assert.equal(toHex(clientSecret), toHex(serverSecret));
		assert.equal(clientSecret.length, 256);
		assert.ok(bytesToBigInt(clientSecret) > 1n && bytesToBigInt(clientSecret) < p - 1n);
	});

	it("rejects invalid public values (0, 1, p-1, wrong length)", async () => {
		const kx = new DhKeyExchange();
		const init = await kx.initServer();
		const p = BigInt(`0x${DH_PRIME_HEX}`);

		for (const bad of [0n, 1n, p - 1n]) {
			await assert.rejects(kx.completeServer(bigIntToBytes(bad, 256), init.state));
		}
		await assert.rejects(kx.completeServer(new Uint8Array(255), init.state));
	});
});

describe("bytes helpers", () => {
	it("bigIntToBytes / bytesToBigInt round-trip and left-pad with zeros", () => {
		const bytes = bigIntToBytes(0x0102n, 4);
		assert.deepEqual([...bytes], [0, 0, 1, 2]);
		assert.equal(bytesToBigInt(bytes), 0x0102n);
		assert.throws(() => bigIntToBytes(0x1ffn, 1));
	});

	it("modPow computes known values correctly", () => {
		assert.equal(modPow(4n, 13n, 497n), 445n);
		assert.equal(modPow(2n, 0n, 13n), 1n);
	});
});
