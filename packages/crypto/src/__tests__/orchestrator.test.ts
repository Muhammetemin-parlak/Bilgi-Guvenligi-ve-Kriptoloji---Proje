import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { KeyExchangeOrchestrator } from "../orchestrator.ts";
import type { KeyExchangeMethod } from "../types.ts";

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

const METHODS: KeyExchangeMethod[] = ["RSA-2048", "DH-2048", "ECDH", "KYBER-768"];

/** docs/protocol.md 4.2'deki ağ akışını, yönteme göre uçtan uca simüle eder. */
async function runHandshake(orch: KeyExchangeOrchestrator, method: KeyExchangeMethod) {
	const clientId = "client-1";
	const clientSide = orch.getStrategy(method);

	let serverSecret: Uint8Array;
	let clientSecret: Uint8Array;
	let wire: { serverPublicKey: Uint8Array; clientPayload: Uint8Array };

	if (orch.requiresServerKeyRound(method)) {
		// RSA / Kyber: sunucu anahtarı -> istemci payload -> sunucu çözer
		const init = await orch.initServer(method);
		const client = await clientSide.clientBegin(init.serverPublicKey);
		serverSecret = await orch.completeServer(method, client.clientPayload, init.state);
		clientSecret = await clientSide.clientFinish(client.state, null);
		wire = { serverPublicKey: init.serverPublicKey, clientPayload: client.clientPayload };
	} else {
		// ECDH / DH: istemci payload -> sunucu payload döner
		const client = await clientSide.clientBegin(null);
		const init = await orch.initServer(method);
		serverSecret = await orch.completeServer(method, client.clientPayload, init.state);
		clientSecret = await clientSide.clientFinish(client.state, init.serverPublicKey);
		wire = { serverPublicKey: init.serverPublicKey, clientPayload: client.clientPayload };
	}

	const serverKey = await orch.deriveAesKey(serverSecret, clientId, method);
	const clientKey = await orch.deriveAesKey(clientSecret, clientId, method);
	return { serverKey, clientKey, wire };
}

describe("KeyExchangeOrchestrator", () => {
	it("4 yöntemi de destekler", () => {
		const orch = new KeyExchangeOrchestrator();
		assert.deepEqual([...orch.supportedMethods()].sort(), [...METHODS].sort());
	});

	for (const method of METHODS) {
		it(`${method}: uçtan uca el sıkışma iki tarafta aynı 16 baytlık AES anahtarını üretir`, async () => {
			const orch = new KeyExchangeOrchestrator();
			const { serverKey, clientKey } = await runHandshake(orch, method);
			assert.equal(serverKey.length, 16);
			assert.equal(toHex(serverKey), toHex(clientKey));
		});
	}

	it("ağdaki veri boyutları docs/protocol.md ile uyumlu", async () => {
		const orch = new KeyExchangeOrchestrator();
		const expected: Record<KeyExchangeMethod, [number, number]> = {
			"ECDH": [65, 65],
			"DH-2048": [256, 256],
			"RSA-2048": [294, 256],
			"KYBER-768": [1184, 1088],
		};
		for (const method of METHODS) {
			const { wire } = await runHandshake(orch, method);
			assert.deepEqual(
				[wire.serverPublicKey.length, wire.clientPayload.length],
				expected[method],
				method,
			);
		}
	});

	it("yöntemler farklı oturumlarda farklı anahtar üretir", async () => {
		const orch = new KeyExchangeOrchestrator();
		for (const method of METHODS) {
			const a = await runHandshake(orch, method);
			const b = await runHandshake(orch, method);
			assert.notEqual(toHex(a.serverKey), toHex(b.serverKey), method);
		}
	});

	it("sadece RSA ve Kyber sunucu anahtarı turu gerektirir", () => {
		const orch = new KeyExchangeOrchestrator();
		assert.equal(orch.requiresServerKeyRound("RSA-2048"), true);
		assert.equal(orch.requiresServerKeyRound("KYBER-768"), true);
		assert.equal(orch.requiresServerKeyRound("ECDH"), false);
		assert.equal(orch.requiresServerKeyRound("DH-2048"), false);
	});

	it("desteklenmeyen yöntemi reddeder", async () => {
		const orch = new KeyExchangeOrchestrator();
		await assert.rejects(orch.initServer("NONE" as KeyExchangeMethod));
	});
});
