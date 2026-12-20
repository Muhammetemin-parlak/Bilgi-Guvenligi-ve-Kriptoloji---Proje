import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { beforeEach, describe, it } from "node:test";
import {
	base64ToBytes,
	createPassthroughCryptoBridge,
} from "../transport/crypto-bridge.ts";
import { WS_FILE_CHUNK_SIZE_BYTES } from "../transport/file-transfer-service.ts";
import type {
	RelayPushEvent,
	SendFileCallbacks,
	SendFileStatus,
} from "../transport/relay-adapter.ts";
import {
	PROTOCOL_VERSION,
	type WebSocketLike,
} from "../transport/rpc-socket.ts";
import { WsRelayAdapter } from "../transport/ws-relay-adapter.ts";

type Listener = (event: unknown) => void;

interface SentEnvelope {
	v: number;
	kind: "req";
	id: string;
	type: string;
	ts: number;
	data: Record<string, unknown>;
}

type Responder = (envelope: SentEnvelope) => unknown | undefined;

class MockWebSocket implements WebSocketLike {
	public static readonly CONNECTING = 0;
	public static readonly OPEN = 1;
	public static readonly CLOSING = 2;
	public static readonly CLOSED = 3;

	public static instances: MockWebSocket[] = [];

	public readyState = MockWebSocket.CONNECTING;
	public readonly sent: string[] = [];
	public closeInfo: { code?: number; reason?: string } | null = null;
	public responder: Responder = () => ({ ok: true });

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

		const envelope = JSON.parse(data) as SentEnvelope;
		const responseData = this.responder(envelope);
		if (responseData === undefined) {
			return;
		}
		queueMicrotask(() => {
			this.simulateMessage({
				v: PROTOCOL_VERSION,
				kind: "res",
				re: envelope.id,
				ok: true,
				data: responseData,
			});
		});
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

	private emit(type: string, event: unknown): void {
		for (const listener of [...(this.listeners.get(type) ?? [])]) {
			listener(event);
		}
	}
}

function parseSent(rawJson: string): SentEnvelope {
	return JSON.parse(rawJson) as SentEnvelope;
}

function lastSent(socket: MockWebSocket): SentEnvelope {
	const raw = socket.sent.at(-1);
	assert.ok(raw, "Bir istek çerçevesi gönderilmiş olmalıydı.");
	return parseSent(raw);
}

function createBytes(size: number): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(size);
	for (let index = 0; index < size; index += 1) {
		bytes[index] = (index * 17 + 3) % 256;
	}
	return bytes;
}

function flush(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

async function connectAdapter(): Promise<{
	adapter: WsRelayAdapter;
	socket: MockWebSocket;
	statuses: string[];
}> {
	const passthrough = createPassthroughCryptoBridge();
	const stubPublicKey = Buffer.alloc(65, 7);
	stubPublicKey[0] = 0x04;
	const adapter = new WsRelayAdapter({
		WebSocketImpl: MockWebSocket,
		webSocketUrl: "ws://relay.test/ws",
		requestTimeoutMs: 1_000,
		fileTransferTimeoutMs: 1_000,
		cryptoBridge: {
			...passthrough,
			identity: {
				getPublicKeyBase64: async () => stubPublicKey.toString("base64"),
				getFingerprintHex: async () => "ab".repeat(32),
			},
			signatures: {
				signBytes: async () => Buffer.alloc(64, 9).toString("base64"),
				verifyBytes: async () => false,
			},
		},
	});
	const statuses: string[] = [];
	adapter.onStatusChange((status) => {
		statuses.push(status);
	});

	const connectPromise = adapter.connect({
		clientId: "client-42",
		displayName: "Ada Lovelace",
		mode: "INSECURE",
		method: "ECDH",
	});
	const socket = MockWebSocket.instances.at(-1);
	assert.ok(socket, "Mock WebSocket oluşturulmalıydı.");
	socket.simulateOpen();
	await connectPromise;

	return { adapter, socket, statuses };
}

beforeEach(() => {
	MockWebSocket.instances = [];
});

describe("WsRelayAdapter", () => {
	it("connects with clientId and name URL query parameters", async () => {
		const { adapter, socket, statuses } = await connectAdapter();

		const url = new URL(socket.url);
		assert.equal(url.protocol, "ws:");
		assert.equal(url.pathname, "/ws");
		assert.equal(url.searchParams.get("clientId"), "client-42");
		assert.equal(url.searchParams.get("name"), "Ada Lovelace");

		assert.equal(adapter.getMode(), "ws");
		assert.equal(adapter.getClientId(), "client-42");
		assert.equal(adapter.getStatus(), "connected");
		assert.deepEqual(statuses, ["connecting", "connected"]);
		assert.equal(adapter.hasSessionKey(), false);

		await adapter.disconnect();
		assert.equal(adapter.getStatus(), "disconnected");
	});

	it("sends a message.send Envelope v1 request and resolves a ChatMessage", async () => {
		const { adapter, socket } = await connectAdapter();
		const wireFrames: string[] = [];
		adapter.onWireFrame((event) => {
			if (event.direction === "outbound") {
				wireFrames.push(event.envelope.kind);
			}
		});
		socket.responder = () => ({ accepted: true });

		const message = await adapter.sendMessage({
			roomId: "room-1",
			text: "merhaba dünya",
			mode: "INSECURE",
			aesEngine: "LIBRARY",
		});

		const envelope = lastSent(socket);
		assert.equal(envelope.v, PROTOCOL_VERSION);
		assert.equal(envelope.kind, "req");
		assert.equal(envelope.type, "message.send");
		assert.equal(envelope.data.roomId, "room-1");
		assert.equal(envelope.data.mode, "INSECURE");
		assert.equal(envelope.data.nonce, null);
		assert.equal(envelope.data.seq, null);
		assert.equal(envelope.data.payload, "merhaba dünya");
		assert.equal(envelope.data.to, null);
		assert.equal(typeof envelope.data.messageId, "string");

		assert.equal(message.id, envelope.data.messageId);
		assert.equal(message.roomId, "room-1");
		assert.equal(message.from, "self");
		assert.equal(message.fromName, "Ada Lovelace");
		assert.equal(message.mode, "INSECURE");
		assert.equal(message.text, "merhaba dünya");
		assert.equal(message.status, "sent");
		assert.equal(typeof message.timestamp, "number");
		assert.equal("aesEngine" in message, false);

		assert.deepEqual(wireFrames, ["req"]);
		await adapter.disconnect();
	});

	it("splits a 131_500 byte file into three 64 KiB chunks with real SHA-256", async () => {
		const { adapter, socket } = await connectAdapter();
		socket.responder = () => ({ ok: true });

		const sizeBytes = 131_500;
		const bytes = createBytes(sizeBytes);
		const file = new File([bytes], "buyuk.bin", {
			type: "application/octet-stream",
		});
		const expectedSha256 = createHash("sha256").update(bytes).digest("hex");

		const progress: number[] = [];
		const chunkCalls: Array<[number, number]> = [];
		const statusChanges: SendFileStatus[] = [];
		const callbacks: SendFileCallbacks = {
			onProgress: (value) => progress.push(value),
			onChunk: (chunkIndex, totalChunks) =>
				chunkCalls.push([chunkIndex, totalChunks]),
			onStatusChange: (status) => statusChanges.push(status),
		};

		const transfer = await adapter.sendFile(
			{
				roomId: "room-1",
				file,
				mode: "INSECURE",
				aesEngine: "LIBRARY",
			},
			callbacks,
		);

		const envelopes = socket.sent
			.map(parseSent)
			.filter((envelope) => envelope.type.startsWith("file."));
		assert.deepEqual(
			envelopes.map((envelope) => envelope.type),
			["file.start", "file.chunk", "file.chunk", "file.chunk", "file.end"],
		);
		assert.equal(WS_FILE_CHUNK_SIZE_BYTES, 65_536);

		const start = envelopes[0];
		assert.ok(start);
		assert.equal(start.data.fileName, "buyuk.bin");
		assert.equal(start.data.sizeBytes, sizeBytes);
		assert.equal(start.data.totalChunks, 3);
		assert.match(String(start.data.sha256), /^[0-9a-f]{64}$/);
		assert.equal(start.data.sha256, expectedSha256);

		const chunkEnvelopes = envelopes.slice(1, 4);
		assert.deepEqual(
			chunkEnvelopes.map((envelope) => envelope.data.chunkIndex),
			[0, 1, 2],
		);
		const chunkBytes = chunkEnvelopes.map((envelope) =>
			base64ToBytes(String(envelope.data.payload)),
		);
		assert.deepEqual(
			chunkBytes.map((chunk) => chunk.byteLength),
			[65_536, 65_536, sizeBytes - 2 * 65_536],
		);
		assert.deepEqual(chunkBytes[0], bytes.slice(0, 65_536));
		assert.deepEqual(chunkBytes[2], bytes.slice(131_072));

		const end = envelopes[4];
		assert.ok(end);
		assert.equal(end.data.transferId, start.data.transferId);

		assert.deepEqual(chunkCalls, [
			[0, 3],
			[1, 3],
			[2, 3],
		]);
		assert.equal(progress[0], 0);
		assert.equal(progress.at(-1), 100);
		assert.deepEqual(statusChanges, ["transferring", "completed"]);

		assert.equal(transfer.transferId, start.data.transferId);
		assert.equal(transfer.direction, "upload");
		assert.equal(transfer.status, "completed");
		assert.equal(transfer.progress, 100);
		assert.equal(transfer.sha256, expectedSha256);
		assert.equal(transfer.fromName, "Ada Lovelace");

		await adapter.disconnect();
	});

	it("dispatches clients.list and chat.message push frames to typed listeners", async () => {
		const { adapter, socket } = await connectAdapter();
		const events: RelayPushEvent[] = [];
		adapter.onEvent((event) => events.push(event));

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "clients.list",
			ts: 1_733_000_000_000,
			data: {
				clients: [
					{ clientId: "c-1", name: "Ada", secure: false, method: "ECDH" },
					{ clientId: "c-2", name: "Bob", secure: true, method: "KYBER-768" },
					{ name: "geçersiz-kayıt" },
				],
			},
		});

		socket.simulateMessage({
			v: PROTOCOL_VERSION,
			kind: "push",
			type: "chat.message",
			ts: 1_733_000_000_100,
			data: {
				messageId: "m-9",
				roomId: "room-1",
				from: "c-2",
				fromName: "Bob",
				mode: "INSECURE",
				payload: "selam",
				timestamp: 1_733_000_000_100,
			},
		});

		await flush();

		assert.equal(events.length, 2);

		const clientsEvent = events[0];
		assert.ok(clientsEvent);
		assert.equal(clientsEvent.type, "clients.list");
		if (clientsEvent.type === "clients.list") {
			assert.equal(clientsEvent.clients.length, 2);
			assert.deepEqual(clientsEvent.clients[0], {
				clientId: "c-1",
				name: "Ada",
				secure: false,
				method: "ECDH",
			});
			assert.deepEqual(clientsEvent.clients[1], {
				clientId: "c-2",
				name: "Bob",
				secure: true,
				method: "KYBER-768",
			});
		}

		const chatEvent = events[1];
		assert.ok(chatEvent);
		assert.equal(chatEvent.type, "chat.message");
		if (chatEvent.type === "chat.message") {
			assert.equal(chatEvent.message.id, "m-9");
			assert.equal(chatEvent.message.roomId, "room-1");
			assert.equal(chatEvent.message.from, "c-2");
			assert.equal(chatEvent.message.fromName, "Bob");
			assert.equal(chatEvent.message.mode, "INSECURE");
			assert.equal(chatEvent.message.text, "selam");
			assert.equal(chatEvent.message.status, "sent");
			assert.equal(chatEvent.message.timestamp, 1_733_000_000_100);
			assert.equal("aesEngine" in chatEvent.message, false);
		}

		await adapter.disconnect();
	});
});
