import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { PushEnvelope } from "@kripto/protocol";
import { wireFrameToInspectorPacket } from "../features/inspector/model/wire-frame-mapper.ts";
import {
	MAX_FRAME_BYTES,
	PROTOCOL_VERSION,
	RemoteError,
	RequestTimeoutError,
	RpcSocket,
	type WebSocketLike,
	type WireFrameEvent,
} from "../transport/rpc-socket.ts";

type Listener = (event: unknown) => void;

class MockWebSocket implements WebSocketLike {
	public static readonly CONNECTING = 0;
	public static readonly OPEN = 1;
	public static readonly CLOSING = 2;
	public static readonly CLOSED = 3;

	public static instances: MockWebSocket[] = [];

	public readyState = MockWebSocket.CONNECTING;
	public readonly sent: string[] = [];
	public closeInfo: { code?: number; reason?: string } | null = null;

	public readonly url: string;

	private readonly listeners = new Map<string, Set<Listener>>();

	constructor(url: string) {
		this.url = url;
		MockWebSocket.instances.push(this);
	}

	public send(data: string): void {
		if (this.readyState !== MockWebSocket.OPEN) {
			throw new Error("Mock socket açık değil.");
		}
		this.sent.push(data);
	}

	public close(code?: number, reason?: string): void {
		this.closeInfo = { code, reason };
		this.readyState = MockWebSocket.CLOSED;
		this.emit("close", { code: code ?? 1000, reason: reason ?? "" });
	}

	public addEventListener(type: string, listener: Listener): void {
		let handlers = this.listeners.get(type);
		if (!handlers) {
			handlers = new Set<Listener>();
			this.listeners.set(type, handlers);
		}
		handlers.add(listener);
	}

	public removeEventListener(type: string, listener: Listener): void {
		this.listeners.get(type)?.delete(listener);
	}

	public simulateOpen(): void {
		this.readyState = MockWebSocket.OPEN;
		this.emit("open", {});
	}

	public simulateMessage(payload: unknown): void {
		const data =
			typeof payload === "string" ? payload : JSON.stringify(payload);
		this.emit("message", { data });
	}

	public simulateClose(code = 1000, reason = ""): void {
		this.readyState = MockWebSocket.CLOSED;
		this.emit("close", { code, reason });
	}

	public simulateError(): void {
		this.emit("error", {});
	}

	private emit(type: string, event: unknown): void {
		for (const listener of [...(this.listeners.get(type) ?? [])]) {
			listener(event);
		}
	}
}

async function createConnectedSocket(): Promise<{
	rpc: RpcSocket;
	socket: MockWebSocket;
}> {
	const rpc = new RpcSocket({ WebSocketImpl: MockWebSocket });
	const connectPromise = rpc.connect("ws://test.local/ws");
	const socket = MockWebSocket.instances.at(-1);
	assert.ok(socket, "Mock WebSocket oluşturulmalıydı.");
	socket.simulateOpen();
	await connectPromise;
	return { rpc, socket };
}

beforeEach(() => {
	MockWebSocket.instances = [];
});

describe("RpcSocket", () => {
	it("connects, sends an Envelope v1 request, and resolves the successful response", async () => {
		const { rpc, socket } = await createConnectedSocket();
		assert.equal(rpc.status, "open");

		const requestPromise = rpc.request<{ ping: string }, { pong: string }>(
			"ping.echo",
			{ ping: "merhaba" },
		);

		assert.equal(socket.sent.length, 1);
		const rawRequest = socket.sent[0];
		assert.ok(rawRequest);

		const outbound = JSON.parse(rawRequest) as {
			v: number;
			kind: string;
			id: string;
			type: string;
			ts: number;
			data: { ping: string };
		};
		assert.equal(outbound.v, PROTOCOL_VERSION);
		assert.equal(outbound.kind, "req");
		assert.equal(outbound.id, "r1");
		assert.equal(outbound.type, "ping.echo");
		assert.equal(typeof outbound.ts, "number");
		assert.deepEqual(outbound.data, { ping: "merhaba" });

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "res",
			re: "r1",
			ok: true,
			data: { pong: "dunya" },
		});

		assert.deepEqual(await requestPromise, { pong: "dunya" });
		rpc.disconnect();
	});

	it("rejects with RemoteError when the response envelope is not ok", async () => {
		const { rpc, socket } = await createConnectedSocket();

		const requestPromise = rpc.request("message.send", { text: "test" });
		assert.ok(socket.sent[0]);

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "res",
			re: "r1",
			ok: false,
			error: {
				code: "INVALID_PAYLOAD",
				message: "Geçersiz istek verisi.",
			},
		});

		await assert.rejects(requestPromise, (error: unknown) => {
			assert.ok(error instanceof RemoteError);
			assert.equal(error.code, "INVALID_PAYLOAD");
			assert.equal(error.message, "Geçersiz istek verisi.");
			return true;
		});

		rpc.disconnect();
	});

	it("rejects pending requests with RequestTimeoutError after the timeout", async () => {
		const { rpc } = await createConnectedSocket();

		const requestPromise = rpc.request("slow.operation", {}, { timeoutMs: 5 });

		await assert.rejects(requestPromise, (error: unknown) => {
			assert.ok(error instanceof RequestTimeoutError);
			assert.equal(error.requestType, "slow.operation");
			assert.equal(error.timeoutMs, 5);
			return true;
		});

		rpc.disconnect();
	});

	it("rejects cleanly when an AbortSignal aborts a pending request", async () => {
		const { rpc } = await createConnectedSocket();
		const controller = new AbortController();

		const requestPromise = rpc.request(
			"slow.operation",
			{},
			{ signal: controller.signal },
		);
		controller.abort();

		await assert.rejects(requestPromise, (error: unknown) => {
			assert.ok(error instanceof Error);
			assert.equal(error.name, "AbortError");
			return true;
		});
		assert.equal(rpc.status, "open");

		const preAborted = new AbortController();
		preAborted.abort();
		await assert.rejects(
			rpc.request("already.aborted", {}, { signal: preAborted.signal }),
			(error: unknown) => {
				assert.ok(error instanceof Error);
				assert.equal(error.name, "AbortError");
				return true;
			},
		);

		rpc.disconnect();
	});

	it("dispatches push frames to typed and wildcard listeners", async () => {
		const { rpc, socket } = await createConnectedSocket();
		const typed: PushEnvelope<{ clients: unknown[] }>[] = [];
		const wildcard: PushEnvelope[] = [];

		const offTyped = rpc.onPush<{ clients: unknown[] }>(
			"clients.list",
			(envelope) => {
				typed.push(envelope);
			},
		);
		const offWildcard = rpc.onPush("*", (envelope) => {
			wildcard.push(envelope);
		});

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "clients.list",
			ts: 1_733_000_000_000,
			data: { clients: [] },
		});

		assert.equal(typed.length, 1);
		assert.deepEqual(typed[0]?.data, { clients: [] });
		assert.equal(wildcard.length, 1);
		assert.equal(wildcard[0]?.type, "clients.list");

		offTyped();
		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "clients.list",
			ts: 1_733_000_000_001,
			data: { clients: [] },
		});

		assert.equal(typed.length, 1);
		assert.equal(wildcard.length, 2);

		offWildcard();
		rpc.disconnect();
	});

	it("captures outbound requests and inbound responses/pushes on the wire listener", async () => {
		const { rpc, socket } = await createConnectedSocket();
		const frames: WireFrameEvent[] = [];
		const offWire = rpc.onWireFrame((event) => {
			frames.push(event);
		});

		const requestPromise = rpc.request("wire.test", { value: 7 });
		const rawRequest = socket.sent[0];
		assert.ok(rawRequest);

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "res",
			re: "r1",
			ok: true,
			data: { accepted: true },
		});
		await requestPromise;

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "clients.list",
			ts: 1_733_000_000_100,
			data: { clients: [] },
		});

		const outbound = frames.find((event) => event.direction === "outbound");
		assert.ok(outbound);
		assert.equal(outbound.rawJson, rawRequest);
		assert.equal(
			outbound.byteLength,
			new TextEncoder().encode(rawRequest).byteLength,
		);
		assert.equal(outbound.envelope.kind, "req");
		if (outbound.envelope.kind === "req") {
			assert.equal(outbound.envelope.id, "r1");
			assert.equal(outbound.envelope.type, "wire.test");
		}

		const inboundResponse = frames.find(
			(event) => event.direction === "inbound" && event.envelope.kind === "res",
		);
		assert.ok(inboundResponse);
		assert.equal(inboundResponse.id, "r1");
		assert.equal(inboundResponse.envelope.kind, "res");

		const inboundPush = frames.find(
			(event) =>
				event.direction === "inbound" && event.envelope.kind === "push",
		);
		assert.ok(inboundPush);
		assert.equal(inboundPush.envelope.kind, "push");
		if (inboundPush.envelope.kind === "push") {
			assert.equal(inboundPush.envelope.type, "clients.list");
		}

		offWire();
		rpc.disconnect();
	});

	it("rejects over-limit frames before writing to the socket", async () => {
		const { rpc, socket } = await createConnectedSocket();
		const sentBefore = socket.sent.length;

		const requestPromise = rpc.request("big.frame", {
			payload: "x".repeat(MAX_FRAME_BYTES),
		});

		await assert.rejects(requestPromise, (error: unknown) => {
			assert.ok(error instanceof Error);
			assert.match(error.message, /üst sınırı/);
			return true;
		});
		assert.equal(socket.sent.length, sentBefore);

		rpc.disconnect();
	});

	it("rejects all pending requests cleanly on disconnect", async () => {
		const { rpc, socket } = await createConnectedSocket();

		const first = rpc.request("pending.first", {});
		const second = rpc.request("pending.second", {});
		rpc.disconnect();

		await assert.rejects(first, /kapatıldı/);
		await assert.rejects(second, /kapatıldı/);
		assert.equal(rpc.status, "closed");
		assert.equal(socket.closeInfo?.code, 1000);
	});

	it("assigns strictly monotonic seq and unique inspector packet IDs across req/res pairs and same-ms pushes", async () => {
		const { rpc, socket } = await createConnectedSocket();
		const frames: WireFrameEvent[] = [];
		const offWire = rpc.onWireFrame((event) => {
			frames.push(event);
		});

		const reqPromise = rpc.request("room.list", {});
		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "res",
			re: "r1",
			ok: true,
			data: { rooms: [] },
		});
		await reqPromise;

		const sameTs = 1_733_000_000_555;
		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "clients.list",
			ts: sameTs,
			data: { clients: [] },
		});
		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "clients.list",
			ts: sameTs,
			data: { clients: [] },
		});

		assert.equal(frames.length, 4);
		assert.deepEqual(
			frames.map((frame) => frame.seq),
			[1, 2, 3, 4],
		);

		const mappedIds = frames.map(
			(frame) =>
				wireFrameToInspectorPacket(frame, {
					roomId: "test-room",
					method: "ECDH",
					aesEngine: "LIBRARY",
				}).id,
		);
		assert.equal(new Set(mappedIds).size, mappedIds.length);

		offWire();
		rpc.disconnect();
	});
});
