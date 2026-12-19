import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
	bytesToHex,
	CipherEngine,
	KeyExchangeOrchestrator,
} from "@kripto/crypto";
import {
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	PROTOCOL_VERSION,
} from "@kripto/protocol";
import { base64ToBytes, bytesToBase64 } from "../lib/encoding.ts";
import { createKriptoCryptoBridge } from "../transport/kripto-crypto-bridge.ts";
import type { RelayPushEvent } from "../transport/relay-adapter.ts";
import { RpcSocket, type WebSocketLike } from "../transport/rpc-socket.ts";
import { WsRelayAdapter } from "../transport/ws-relay-adapter.ts";

class HandshakeMockSocket implements WebSocketLike {
	public readyState = 0;
	private readonly listeners = new Map<string, Set<(event: unknown) => void>>();
	private readonly orchestrator = new KeyExchangeOrchestrator();
	private pendingServerState: unknown = null;
	private pendingMethod: KeyExchangeMethod | null = null;
	private pendingKeyGenMs = 0;
	private pendingServerPubBytes = 0;
	public serverSessionKey: Uint8Array | null = null;
	public readonly clientId: string;

	constructor(url: string) {
		const parsed = new URL(url);
		this.clientId = parsed.searchParams.get("clientId") ?? "client";
	}

	public send(raw: string): void {
		const req = JSON.parse(raw) as {
			id: string;
			type: string;
			data: Record<string, unknown>;
		};
		void this.handleRequest(req);
	}

	private async handleRequest(req: {
		id: string;
		type: string;
		data: Record<string, unknown>;
	}): Promise<void> {
		let data: unknown = { ok: true };
		if (req.type === "session.set-mode") {
			data = { mode: req.data.mode };
		} else if (req.type === "handshake.server-key") {
			const method = req.data.method as KeyExchangeMethod;
			const started = performance.now();
			const init = await this.orchestrator.initServer(method);
			this.pendingKeyGenMs = performance.now() - started;
			this.pendingServerState = init.state;
			this.pendingMethod = method;
			this.pendingServerPubBytes = init.serverPublicKey.byteLength;
			data = {
				method,
				serverPublicKey: bytesToBase64(init.serverPublicKey),
				keyGenMs: this.pendingKeyGenMs,
			};
		} else if (req.type === "handshake.complete") {
			const method = req.data.method as KeyExchangeMethod;
			const clientPayload = base64ToBytes(String(req.data.clientPayload));
			let state = this.pendingServerState;
			let keyGenMs = this.pendingKeyGenMs;
			let serverPayload: Uint8Array | null = null;
			let serverPubBytes = this.pendingServerPubBytes;

			if (!this.orchestrator.requiresServerKeyRound(method)) {
				const started = performance.now();
				const init = await this.orchestrator.initServer(method);
				keyGenMs = performance.now() - started;
				state = init.state;
				serverPayload = init.serverPublicKey;
				serverPubBytes = init.serverPublicKey.byteLength;
			} else if (this.pendingMethod !== method) {
				throw new Error("Unexpected server-key state mismatch");
			}

			const started = performance.now();
			const rawSecret = await this.orchestrator.completeServer(
				method,
				clientPayload,
				state,
			);
			this.serverSessionKey = await this.orchestrator.deriveAesKey(
				rawSecret,
				this.clientId,
				method,
			);
			const exchangeMs = performance.now() - started;
			data = {
				method,
				serverPayload:
					serverPayload === null ? null : bytesToBase64(serverPayload),
				keyGenMs,
				exchangeMs,
				packetBytes: serverPubBytes + clientPayload.byteLength,
			};
		}

		queueMicrotask(() => {
			this.emit("message", {
				data: JSON.stringify({
					v: PROTOCOL_VERSION,
					kind: "res",
					re: req.id,
					ok: true,
					data,
				}),
			});
		});
	}

	public close(): void {
		this.readyState = 3;
		this.emit("close", { code: 1000, reason: "" });
	}

	public addEventListener(
		type: string,
		listener: (event: unknown) => void,
	): void {
		let set = this.listeners.get(type);
		if (!set) {
			set = new Set();
			this.listeners.set(type, set);
		}
		set.add(listener);
	}

	public removeEventListener(
		type: string,
		listener: (event: unknown) => void,
	): void {
		this.listeners.get(type)?.delete(listener);
	}

	public simulateOpen(): void {
		this.readyState = 1;
		this.emit("open", {});
	}

	public simulatePush(type: string, data: unknown): void {
		this.emit("message", {
			data: JSON.stringify({
				v: PROTOCOL_VERSION,
				kind: "push",
				type,
				ts: Date.now(),
				data,
			}),
		});
	}

	private emit(type: string, event: unknown): void {
		for (const listener of [...(this.listeners.get(type) ?? [])]) {
			listener(event);
		}
	}
}

describe("createKriptoCryptoBridge", () => {
	for (const method of KEY_EXCHANGE_METHODS) {
		it(`completes ${method} handshake and derives identical 16-byte AES key`, async () => {
			let latestSocket: HandshakeMockSocket | null = null;
			class TrackedSocket extends HandshakeMockSocket {
				constructor(url: string) {
					super(url);
					latestSocket = this;
				}
			}
			const rpc = new RpcSocket({
				WebSocketImpl: TrackedSocket,
			});
			const connectPromise = rpc.connect(
				`ws://relay.test/?clientId=client-${method}`,
			);
			assert.ok(latestSocket);
			const socket = latestSocket as HandshakeMockSocket;
			socket.simulateOpen();
			await connectPromise;

			const bridge = createKriptoCryptoBridge();
			const result = await bridge.handshake.startHandshake({
				method,
				rpc,
				clientId: socket.clientId,
			});

			assert.ok(socket.serverSessionKey);
			assert.equal(result.sessionKeyHex, bytesToHex(socket.serverSessionKey));
			assert.equal(result.metrics.method, method);
			assert.ok(result.metrics.packetBytes > 0);

			// Round-trip messages & chunks across MANUAL and LIBRARY engines (including cross-engine)
			const engines: AesEngine[] = ["MANUAL", "LIBRARY"];
			for (const encEngine of engines) {
				for (const decEngine of engines) {
					const encryptedMsg = await bridge.messages.encryptMessage({
						plaintext: `Türkçe şifreli mesaj (${method} / ${encEngine}->${decEngine})`,
						mode: "SECURE",
						aesEngine: encEngine,
					});
					assert.ok(encryptedMsg.iv);
					const decryptedMsg = await bridge.messages.decryptMessage({
						iv: encryptedMsg.iv,
						payload: encryptedMsg.payload,
						mode: "SECURE",
						aesEngine: decEngine,
					});
					assert.equal(
						decryptedMsg,
						`Türkçe şifreli mesaj (${method} / ${encEngine}->${decEngine})`,
					);

					const chunk = new Uint8Array(1024).map((_, i) => (i * 17 + 9) & 0xff);
					const encChunk = await bridge.files.encryptChunk({
						chunk,
						mode: "SECURE",
						aesEngine: encEngine,
					});
					const decChunk = await bridge.files.decryptChunk({
						iv: encChunk.iv,
						payloadBase64: encChunk.payloadBase64,
						mode: "SECURE",
						aesEngine: decEngine,
					});
					assert.deepEqual(decChunk, chunk);
				}
			}

			// Corrupt ciphertext / IV must throw
			const validMsg = await bridge.messages.encryptMessage({
				plaintext: "tamper test",
				mode: "SECURE",
				aesEngine: "LIBRARY",
			});
			assert.ok(validMsg.iv);
			const tamperedIv = base64ToBytes(validMsg.iv);
			tamperedIv[15] = (tamperedIv[15] ?? 0) ^ 0xff;
			await assert.rejects(() =>
				bridge.messages.decryptMessage({
					iv: bytesToBase64(tamperedIv),
					payload: validMsg.payload,
					mode: "SECURE",
					aesEngine: "LIBRARY",
				}),
			);

			rpc.disconnect();
		});
	}

	it("computes real SHA-256 digest via CipherEngine WebCrypto", async () => {
		const bridge = createKriptoCryptoBridge();
		const bytes = new Uint8Array(90_000).map((_, i) => (i * 11 + 3) & 0xff);
		const file = new File([bytes], "test.pdf", { type: "application/pdf" });
		const digest = await bridge.files.computeSha256(file);
		const expected = createHash("sha256").update(bytes).digest("hex");
		assert.equal(digest, expected);
	});
});

describe("FileTransferService active SHA-256 verification and file.available status", () => {
	it("marks file.available as pending, verifies matching SHA-256, and rejects mismatched SHA-256", async () => {
		let latestSocket: HandshakeMockSocket | null = null;
		class TrackedSocket extends HandshakeMockSocket {
			constructor(url: string) {
				super(url);
				latestSocket = this;
			}
		}
		const bridge = createKriptoCryptoBridge();
		const adapter = new WsRelayAdapter({
			cryptoBridge: bridge,
			webSocketUrl: "ws://relay.test/",
			WebSocketImpl: TrackedSocket,
		});

		const events: RelayPushEvent[] = [];
		adapter.onEvent((e) => events.push(e));

		const connectPromise = adapter.connect({
			clientId: "receiver-1",
			displayName: "Alıcı",
			mode: "SECURE",
			method: "ECDH",
		});
		assert.ok(latestSocket);
		const socket = latestSocket as HandshakeMockSocket;
		socket.simulateOpen();
		await connectPromise;

		assert.ok(socket.serverSessionKey);
		const serverCipher = new CipherEngine("MANUAL");
		const fileBytes = new Uint8Array(2048).map((_, i) => (i * 7 + 1) & 0xff);
		const realSha = createHash("sha256").update(fileBytes).digest("hex");

		// 1. file.available emits status: "pending"
		socket.simulatePush("file.available", {
			transferId: "tf-ok",
			roomId: "room-1",
			from: "sender-1",
			fromName: "Gönderen",
			fileName: "dokuman.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
		});
		const avail = events.find((e) => e.type === "file.available");
		assert.ok(avail && avail.type === "file.available");
		assert.equal(avail.transfer.status, "pending");

		// 2. Matching download succeeds
		const okDownload = adapter.downloadFile("room-1", "tf-ok");
		const ivOk = serverCipher.generateIv();
		const encOk = await serverCipher.encrypt(
			fileBytes,
			socket.serverSessionKey,
			ivOk,
		);
		socket.simulatePush("file.start", {
			transferId: "tf-ok",
			roomId: "room-1",
			fileName: "dokuman.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
		});
		socket.simulatePush("file.chunk", {
			transferId: "tf-ok",
			chunkIndex: 0,
			iv: bytesToBase64(ivOk),
			payload: bytesToBase64(encOk),
		});
		socket.simulatePush("file.end", { transferId: "tf-ok", sha256: realSha });

		const blob = await okDownload;
		assert.ok(blob);
		assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), fileBytes);

		// 3. Tampered payload / wrong SHA-256 rejects download with null Blob + errorReason
		const badDownload = adapter.downloadFile("room-1", "tf-bad");
		const ivBad = serverCipher.generateIv();
		const wrongBytes = new Uint8Array(fileBytes);
		wrongBytes[0] = (wrongBytes[0] ?? 0) ^ 0xff;
		const encBad = await serverCipher.encrypt(
			wrongBytes,
			socket.serverSessionKey,
			ivBad,
		);
		socket.simulatePush("file.start", {
			transferId: "tf-bad",
			roomId: "room-1",
			fileName: "bozuk.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
		});
		socket.simulatePush("file.chunk", {
			transferId: "tf-bad",
			chunkIndex: 0,
			iv: bytesToBase64(ivBad),
			payload: bytesToBase64(encBad),
		});
		socket.simulatePush("file.end", { transferId: "tf-bad", sha256: realSha });

		const badBlob = await badDownload;
		assert.equal(badBlob, null);
		const failEvent = events.find(
			(e) => e.type === "file.complete" && e.transferId === "tf-bad",
		);
		assert.ok(failEvent && failEvent.type === "file.complete");
		assert.equal(failEvent.blob, null);
		assert.match(failEvent.errorReason ?? "", /SHA-256/);

		await adapter.disconnect();
	});
});
