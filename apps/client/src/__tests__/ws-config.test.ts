import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	getRelayHttpBaseUrl,
	resolveRelayAssetUrl,
	resolveWebSocketUrl,
} from "../lib/ws-config.ts";

describe("resolveWebSocketUrl", () => {
	it("returns default ws://localhost:3001 when no env or host is provided", () => {
		assert.equal(resolveWebSocketUrl(), "ws://localhost:3001");
	});

	it("uses locationHostname and default port when env vars are omitted", () => {
		assert.equal(
			resolveWebSocketUrl({}, "192.168.1.42"),
			"ws://192.168.1.42:3001",
		);
	});

	it("prioritizes VITE_WS_URL and coerces wss:// or https:// to plain ws://", () => {
		assert.equal(
			resolveWebSocketUrl(
				{
					VITE_WS_URL: "wss://relay.example.local:4500",
					VITE_WS_HOST: "ignored.local",
					VITE_WS_PORT: "9999",
				},
				"192.168.1.42",
			),
			"ws://relay.example.local:4500",
		);
		assert.equal(
			resolveWebSocketUrl({
				VITE_WS_URL: "https://10.0.0.2:3001",
			}),
			"ws://10.0.0.2:3001",
		);
	});

	it("adds ws:// scheme when VITE_WS_URL omits scheme", () => {
		assert.equal(
			resolveWebSocketUrl({ VITE_WS_URL: "10.0.0.15:8080" }),
			"ws://10.0.0.15:8080",
		);
	});

	it("combines VITE_WS_HOST and VITE_WS_PORT and ignores blank strings", () => {
		assert.equal(
			resolveWebSocketUrl(
				{
					VITE_WS_URL: "   ",
					VITE_WS_HOST: "10.20.30.40",
					VITE_WS_PORT: "4001",
				},
				"localhost",
			),
			"ws://10.20.30.40:4001",
		);
	});
});

describe("resolveRelayAssetUrl", () => {
	it("resolves relative /avatars and /banners URLs against the relay HTTP base for LAN access", () => {
		assert.equal(
			getRelayHttpBaseUrl("ws://172.17.17.170:3001"),
			"http://172.17.17.170:3001",
		);
		assert.equal(
			resolveRelayAssetUrl(
				"/avatars/0123456789abcdef0123456789abcdef.webp",
				"ws://172.17.17.170:3001",
			),
			"http://172.17.17.170:3001/avatars/0123456789abcdef0123456789abcdef.webp",
		);
		assert.equal(
			resolveRelayAssetUrl(
				"/banners/0123456789abcdef0123456789abcdef.png",
				"ws://172.17.17.170:3001",
			),
			"http://172.17.17.170:3001/banners/0123456789abcdef0123456789abcdef.png",
		);
	});

	it("preserves data:, blob:, and http(s) URLs and returns undefined for empty values", () => {
		assert.equal(
			resolveRelayAssetUrl("data:image/png;base64,abc", "ws://localhost:3001"),
			"data:image/png;base64,abc",
		);
		assert.equal(
			resolveRelayAssetUrl("https://cdn.example/a.png", "ws://localhost:3001"),
			"https://cdn.example/a.png",
		);
		assert.equal(resolveRelayAssetUrl("", "ws://localhost:3001"), undefined);
		assert.equal(resolveRelayAssetUrl(null, "ws://localhost:3001"), undefined);
	});
});
