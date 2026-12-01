import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import WebSocket from "ws";
import { createRelayServer } from "../server.ts";

describe("@kripto/server startup check", () => {
	it("accepts a WebSocket connection and shuts down cleanly", async () => {
		const server = createRelayServer({ host: "127.0.0.1", port: 0 });
		await new Promise<void>((resolve) => server.wss.once("listening", resolve));

		const addr = server.wss.address() as AddressInfo;
		const client = new WebSocket(`ws://127.0.0.1:${addr.port}?clientId=smoke-1`);

		await new Promise<void>((resolve, reject) => {
			client.once("open", () => resolve());
			client.once("error", reject);
		});

		assert.equal(client.readyState, WebSocket.OPEN);
		client.close();
		await server.close();
	});
});
