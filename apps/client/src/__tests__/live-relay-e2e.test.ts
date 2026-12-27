import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { KEY_EXCHANGE_METHODS } from "@kripto/protocol";
import { createRelayAdapter, type RelayPushEvent } from "../transport/index.ts";
import { RemoteError, type WireFrameEvent } from "../transport/rpc-socket.ts";

function getFreePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const srv = createServer();
		srv.listen(0, "127.0.0.1", () => {
			const addr = srv.address() as AddressInfo;
			const port = addr.port;
			srv.close((err) => (err ? reject(err) : resolve(port)));
		});
		srv.once("error", reject);
	});
}

function startServerProcess(
	port: number,
	storageDir: string,
): Promise<ChildProcess> {
	const entry = fileURLToPath(
		new URL("../../../server/src/index.ts", import.meta.url),
	);
	const child = spawn(process.execPath, ["--experimental-strip-types", entry], {
		env: {
			...process.env,
			HOST: "127.0.0.1",
			PORT: String(port),
			STORAGE_DIR: storageDir,
		},
		stdio: ["ignore", "pipe", "pipe"],
	});

	return new Promise((resolve, reject) => {
		let settled = false;
		let logs = "";

		const timer = setTimeout(() => {
			if (settled) return;
			settled = true;
			child.kill("SIGKILL");
			reject(new Error(`Server startup timed out.\nLogs:\n${logs}`));
		}, 10_000);

		const onData = (chunk: Buffer) => {
			logs += chunk.toString("utf8");
			if (!settled && logs.includes("[SERVER] WebSocket sunucusu")) {
				settled = true;
				clearTimeout(timer);
				resolve(child);
			}
		};

		child.stdout?.on("data", onData);
		child.stderr?.on("data", onData);
		child.once("error", (err) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(err);
		});
		child.once("exit", (code) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(new Error(`Server exited early (code=${code}).\nLogs:\n${logs}`));
		});
	});
}

function waitForEvent<T extends RelayPushEvent["type"]>(
	events: RelayPushEvent[],
	type: T,
	predicate: (event: Extract<RelayPushEvent, { type: T }>) => boolean,
	label: string,
	timeoutMs = 5_000,
	fromIndex = 0,
): Promise<Extract<RelayPushEvent, { type: T }>> {
	const find = () =>
		events
			.slice(fromIndex)
			.find(
				(event): event is Extract<RelayPushEvent, { type: T }> =>
					event.type === type &&
					predicate(event as Extract<RelayPushEvent, { type: T }>),
			);

	const immediate = find();
	if (immediate) {
		return Promise.resolve(immediate);
	}

	return new Promise((resolve, reject) => {
		const deadline = Date.now() + timeoutMs;
		const timer = setInterval(() => {
			const matched = find();
			if (matched) {
				clearInterval(timer);
				resolve(matched);
				return;
			}
			if (Date.now() > deadline) {
				clearInterval(timer);
				reject(new Error(`Timed out waiting for ${label}`));
			}
		}, 20);
	});
}

describe("Live Client <-> Server End-to-End Integration", () => {
	let port: number;
	let storageDir: string;
	let serverProcess: ChildProcess | null = null;

	before(async () => {
		port = await getFreePort();
		storageDir = await mkdtemp(path.join(tmpdir(), "kripto-live-e2e-"));
		serverProcess = await startServerProcess(port, storageDir);
	});

	after(async () => {
		if (serverProcess && serverProcess.exitCode === null) {
			serverProcess.kill("SIGTERM");
			await new Promise<void>((resolve) => {
				const killTimer = setTimeout(() => {
					if (serverProcess && serverProcess.exitCode === null) {
						serverProcess.kill("SIGKILL");
					}
					resolve();
				}, 2_000);
				serverProcess?.once("exit", () => {
					clearTimeout(killTimer);
					resolve();
				});
			});
		}
		await rm(storageDir, { recursive: true, force: true });
	});

	it("runs all 4 KEX methods, rooms, cross-engine AES messaging, policy checks, and 64 KiB file transfers over live WS", async () => {
		const wsUrl = `ws://127.0.0.1:${port}`;
		const alice = createRelayAdapter({ webSocketUrl: wsUrl });
		const bob = createRelayAdapter({ webSocketUrl: wsUrl });

		const aliceEvents: RelayPushEvent[] = [];
		const bobEvents: RelayPushEvent[] = [];
		const aliceFrames: WireFrameEvent[] = [];
		const bobFrames: WireFrameEvent[] = [];

		alice.onEvent((event) => aliceEvents.push(event));
		bob.onEvent((event) => bobEvents.push(event));
		alice.onWireFrame((frame) => aliceFrames.push(frame));
		bob.onWireFrame((frame) => bobFrames.push(frame));

		try {
			await Promise.all([
				alice.connect({
					clientId: "alice-e2e",
					displayName: "Alice",
					mode: "SECURE",
					method: "ECDH",
				}),
				bob.connect({
					clientId: "bob-e2e",
					displayName: "Bob",
					mode: "SECURE",
					method: "KYBER-768",
				}),
			]);

			// 1. Verify all 4 KEX methods produce live handshake metrics
			const initialAliceMetrics = alice.getHandshakeMetrics?.();
			assert.ok(initialAliceMetrics);
			assert.equal(initialAliceMetrics.method, "ECDH");
			assert.ok(initialAliceMetrics.packetBytes > 0);

			for (const method of KEY_EXCHANGE_METHODS) {
				const metrics = await alice.rekey(method);
				assert.equal(metrics.method, method);
				assert.ok(metrics.packetBytes > 0);
				assert.ok(metrics.keyGenMs >= 0);
				assert.ok(metrics.exchangeMs >= 0);
			}

			// 2. Public & private room creation, visibility, join by code, members, profile update
			const publicRoom = await alice.createRoom({
				id: "live-public",
				name: "Canlı Açık Oda",
				visibility: "public",
				mode: "SECURE",
			});
			assert.equal(publicRoom.id, "live-public");

			const privateRoom = await alice.createRoom({
				id: "live-private",
				name: "Canlı Gizli Oda",
				visibility: "private",
				mode: "SECURE",
			});
			assert.ok(privateRoom.joinCode);
			assert.match(privateRoom.joinCode, /^\d{6}$/);

			// Before joining private room, Bob only sees the public room
			const bobRooms = await bob.listRooms();
			assert.deepEqual(
				bobRooms.map((r) => r.id),
				["live-public"],
			);

			// Bob joins the private room using only the 6-digit code
			const joinedByCode = await bob.joinRoomByCode(privateRoom.joinCode);
			assert.equal(joinedByCode.roomId, "live-private");
			assert.equal(joinedByCode.members?.length, 2);

			// Bob updates profile and Alice sees it in room.members
			await bob.updateProfile({ displayName: "Bob Updated" });
			const updatedMembersEvent = await waitForEvent(
				aliceEvents,
				"room.members",
				(event) =>
					event.roomId === "live-private" &&
					event.members.some(
						(m) => m.clientId === "bob-e2e" && m.name === "Bob Updated",
					),
				"updated room.members push",
			);
			assert.equal(updatedMembersEvent.members.length, 2);

			// 3. Cross-engine SECURE messages (MANUAL -> server -> LIBRARY and vice versa)
			const secretTextAtoB = "Gizli mesaj A->B (MANUAL->LIBRARY)";
			await alice.sendMessage({
				roomId: "live-private",
				text: secretTextAtoB,
				mode: "SECURE",
				aesEngine: "MANUAL",
			});

			const bobReceived = await waitForEvent(
				bobEvents,
				"chat.message",
				(event) => event.message.roomId === "live-private",
				"Bob chat.message push",
			);
			assert.equal(bobReceived.message.text, secretTextAtoB);
			assert.equal(bobReceived.message.status, "sent");

			// Verify wire frames do NOT leak plaintext
			const outboundFrameA = aliceFrames.find(
				(f) =>
					f.direction === "outbound" &&
					f.envelope.kind === "req" &&
					f.envelope.type === "message.send",
			);
			assert.ok(outboundFrameA);
			assert.equal(outboundFrameA.rawJson.includes(secretTextAtoB), false);

			const secretTextBtoA = "Yanıt B->A (LIBRARY->MANUAL)";
			await bob.sendMessage({
				roomId: "live-private",
				text: secretTextBtoA,
				mode: "SECURE",
				aesEngine: "LIBRARY",
			});
			const aliceReceived = await waitForEvent(
				aliceEvents,
				"chat.message",
				(event) => event.message.roomId === "live-private",
				"Alice chat.message push",
			);
			assert.equal(aliceReceived.message.text, secretTextBtoA);

			// 4. Room policy checks: SECURE room rejects INSECURE; INSECURE room permits INSECURE with active SECURE session key
			await assert.rejects(
				alice.sendMessage({
					roomId: "live-private",
					text: "düz metin yasak",
					mode: "INSECURE",
					aesEngine: "LIBRARY",
				}),
				(error: unknown) =>
					error instanceof RemoteError && error.code === "MODE_MISMATCH",
			);

			const insecureRoom = await alice.createRoom({
				id: "live-insecure",
				name: "Açık Mod Odası",
				visibility: "public",
				mode: "INSECURE",
			});
			await bob.joinRoom({ roomId: insecureRoom.id });

			await alice.sendMessage({
				roomId: insecureRoom.id,
				text: "Açık odadan düz selam",
				mode: "INSECURE",
				aesEngine: "LIBRARY",
			});
			const bobOpenMsg = await waitForEvent(
				bobEvents,
				"chat.message",
				(event) => event.message.roomId === insecureRoom.id,
				"Bob INSECURE room chat.message",
			);
			assert.equal(bobOpenMsg.message.text, "Açık odadan düz selam");
			assert.equal(bobOpenMsg.message.mode, "INSECURE");

			// 5. Multi-chunk (> 130 KiB, 3 chunks) encrypted file upload & download with SHA-256 verification
			// Both return to the private room first (single-room membership rule; founder rejoins without code)
			await alice.joinRoom({ roomId: "live-private" });
			await bob.joinRoom({
				roomId: "live-private",
				joinCode: privateRoom.joinCode,
			});

			const fileBytes = new Uint8Array(140_000).map(
				(_, idx) => (idx * 37 + 11) & 0xff,
			);
			const expectedSha256 = createHash("sha256")
				.update(fileBytes)
				.digest("hex");
			const uploadFile = new File([fileBytes], "kripto-live.pdf", {
				type: "application/pdf",
			});

			const uploaded = await alice.sendFile({
				transferId: "live-file-1",
				roomId: "live-private",
				file: uploadFile,
				description: "Canlı test dosyası",
				mode: "SECURE",
				aesEngine: "LIBRARY",
			});
			assert.equal(uploaded.status, "completed");
			assert.equal(uploaded.sha256, expectedSha256);

			const availableEvent = await waitForEvent(
				bobEvents,
				"file.available",
				(event) => event.transfer.transferId === "live-file-1",
				"Bob file.available push",
			);
			assert.equal(availableEvent.transfer.status, "pending");
			assert.equal(availableEvent.transfer.sha256, expectedSha256);

			const downloadedBlob = await bob.downloadFile(
				"live-private",
				"live-file-1",
			);
			assert.ok(downloadedBlob);
			const downloadedBytes = new Uint8Array(
				await downloadedBlob.arrayBuffer(),
			);
			assert.deepEqual(downloadedBytes, fileBytes);
			assert.equal(
				createHash("sha256").update(downloadedBytes).digest("hex"),
				expectedSha256,
			);

			const bobComplete = await waitForEvent(
				bobEvents,
				"file.complete",
				(event) => event.transferId === "live-file-1",
				"Bob file.complete event",
			);
			assert.equal(bobComplete.errorReason, undefined);
			assert.equal(bobComplete.sha256, expectedSha256);

			// 6. Late-joining client: transport-only previewRoom, RSA handshake, encrypted chat.history + file history, and single-room transition
			const charlie = createRelayAdapter({ webSocketUrl: wsUrl });
			try {
				await charlie.connect({
					clientId: "charlie-e2e",
					displayName: "Charlie",
					mode: "SECURE",
					method: "ECDH",
					skipHandshake: true,
				});
				assert.equal(charlie.hasSessionKey?.(), false);

				const missingPreview = await charlie.previewRoom("olmayan-oda");
				assert.equal(missingPreview.exists, false);

				const publicPreview = await charlie.previewRoom("live-public");
				assert.equal(publicPreview.exists, true);
				assert.equal(publicPreview.requiresCode, false);
				assert.equal(publicPreview.room?.name, "Canlı Açık Oda");

				const lockedPrivate = await charlie.previewRoom("live-private");
				assert.equal(lockedPrivate.exists, true);
				assert.equal(lockedPrivate.visibility, "private");
				assert.equal(lockedPrivate.requiresCode, true);
				assert.equal(lockedPrivate.codeValid, false);
				assert.equal(lockedPrivate.room, undefined);

				const unlockedPrivate = await charlie.previewRoom(
					"live-private",
					privateRoom.joinCode,
				);
				assert.equal(unlockedPrivate.codeValid, true);
				assert.equal(unlockedPrivate.room?.name, "Canlı Gizli Oda");

				const metrics = await charlie.ensureHandshake?.("RSA-2048");
				assert.equal(metrics?.method, "RSA-2048");
				assert.equal(charlie.hasSessionKey?.(), true);
				assert.ok(charlie.getSessionKeyHex?.());

				await charlie.joinRoom({
					roomId: "live-private",
					joinCode: privateRoom.joinCode,
				});

				const history = await charlie.loadHistory("live-private");
				assert.deepEqual(
					history.messages.map((msg) => msg.text),
					[secretTextAtoB, secretTextBtoA],
				);
				assert.equal(history.transfers.length, 1);
				assert.equal(history.transfers[0]?.transferId, "live-file-1");
				assert.equal(history.transfers[0]?.status, "pending");

				const charlieFileBlob = await charlie.downloadFile(
					"live-private",
					"live-file-1",
				);
				assert.ok(charlieFileBlob);
				const charlieFileBytes = new Uint8Array(
					await charlieFileBlob.arrayBuffer(),
				);
				assert.deepEqual(charlieFileBytes, fileBytes);

				// Regression: a client connected via skipHandshake:true must still
				// have its publicKeyBase64 registered so signed file uploads succeed.
				await charlie.updateProfile({ displayName: "Charlie" });
				const charlieUploadBytes = new Uint8Array(4096);
				for (let i = 0; i < charlieUploadBytes.length; i += 1) {
					charlieUploadBytes[i] = (i * 7 + 13) % 251;
				}
				const charlieUploadFile = new File(
					[charlieUploadBytes],
					"charlie-signed.bin",
					{ type: "application/octet-stream" },
				);
				const charlieUpload = await charlie.sendFile({
					transferId: "live-file-charlie-1",
					roomId: "live-private",
					file: charlieUploadFile,
					mode: "SECURE",
					aesEngine: "LIBRARY",
				});
				assert.equal(charlieUpload.status, "completed");

				// Joining another room automatically removes Charlie from live-private
				await waitForEvent(
					aliceEvents,
					"room.members",
					(event) =>
						event.roomId === "live-private" &&
						event.members.some((m) => m.clientId === "charlie-e2e"),
					"Alice sees Charlie join live-private",
				);
				const aliceEventsBeforeMove = aliceEvents.length;
				await charlie.joinRoom({ roomId: "live-public" });
				const aliceLeftNotice = await waitForEvent(
					aliceEvents,
					"room.members",
					(event) =>
						event.roomId === "live-private" &&
						!event.members.some((m) => m.clientId === "charlie-e2e") &&
						event.members.some((m) => m.clientId === "alice-e2e") &&
						event.members.some((m) => m.clientId === "bob-e2e"),
					"Alice room.members after Charlie leaves live-private",
					5_000,
					aliceEventsBeforeMove,
				);
				assert.equal(aliceLeftNotice.members.length, 2);
			} finally {
				await charlie.disconnect();
			}
		} finally {
			await Promise.all([alice.disconnect(), bob.disconnect()]);
		}
	});
});
