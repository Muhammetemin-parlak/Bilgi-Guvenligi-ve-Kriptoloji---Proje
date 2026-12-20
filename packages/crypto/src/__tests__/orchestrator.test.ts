import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { KeyExchangeOrchestrator } from "../key-exchange/orchestrator.ts";
import type { KeyExchangeMethod } from "../key-exchange/types.ts";
import { TEST_SALT, testHkdfInfo } from "./test-helpers.ts";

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

	const serverKey = await orch.deriveAesKey(serverSecret, TEST_SALT, testHkdfInfo(method, clientId));
	const clientKey = await orch.deriveAesKey(clientSecret, TEST_SALT, testHkdfInfo(method, clientId));
	return { serverKey, clientKey, wire };
}

describe("KeyExchangeOrchestrator", () => {
	it("supports all four methods", () => {
		const orch = new KeyExchangeOrchestrator();
		assert.deepEqual([...orch.supportedMethods()].sort(), [...METHODS].sort());
	});

	for (const method of METHODS) {
		it(`${method}: end-to-end handshake derives the same 16-byte AES key on both sides`, async () => {
			const orch = new KeyExchangeOrchestrator();
			const { serverKey, clientKey } = await runHandshake(orch, method);
			assert.equal(serverKey.length, 16);
			assert.equal(toHex(serverKey), toHex(clientKey));
		});
	}

	it("wire data sizes match docs/protocol.md", async () => {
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

	it("methods derive different keys across sessions", async () => {
		const orch = new KeyExchangeOrchestrator();
		for (const method of METHODS) {
			const a = await runHandshake(orch, method);
			const b = await runHandshake(orch, method);
			assert.notEqual(toHex(a.serverKey), toHex(b.serverKey), method);
		}
	});

	it("only RSA and Kyber require a server-key round trip", () => {
		const orch = new KeyExchangeOrchestrator();
		assert.equal(orch.requiresServerKeyRound("RSA-2048"), true);
		assert.equal(orch.requiresServerKeyRound("KYBER-768"), true);
		assert.equal(orch.requiresServerKeyRound("ECDH"), false);
		assert.equal(orch.requiresServerKeyRound("DH-2048"), false);
	});

	it("rejects unsupported methods", async () => {
		const orch = new KeyExchangeOrchestrator();
		await assert.rejects(orch.initServer("NONE" as KeyExchangeMethod));
	});
});
