import assert from "node:assert/strict";
import { createHash, randomBytes as nodeRandomBytes } from "node:crypto";
import { describe, it } from "node:test";
import {
	bytesToHex,
	CipherEngine,
	KeyExchangeOrchestrator,
} from "@kripto/crypto";
import {
	type AesEngine,
	buildCertificateSigningBytes,
	buildFileAuthorshipSigningBytes,
	buildFileChunkAad,
	buildHandshakeTranscriptBytes,
	buildHkdfInfo,
	buildMessageAad,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	PROTOCOL_VERSION,
} from "@kripto/protocol";
import { base64ToBytes, bytesToBase64 } from "../lib/encoding.ts";
import { createKriptoCryptoBridge } from "../transport/kripto-crypto-bridge.ts";
import type { RelayPushEvent } from "../transport/relay-adapter.ts";
import { RpcSocket, type WebSocketLike } from "../transport/rpc-socket.ts";
import { WsRelayAdapter } from "../transport/ws-relay-adapter.ts";

async function generateTestKeyPair(): Promise<{
	publicKey: CryptoKey;
	privateKey: CryptoKey;
	publicKeyBase64: string;
}> {
	const keyPair = (await crypto.subtle.generateKey(
		{ name: "ECDSA", namedCurve: "P-256" },
		true,
		["sign", "verify"],
	)) as CryptoKeyPair;
	const raw = new Uint8Array(
		await crypto.subtle.exportKey("raw", keyPair.publicKey),
	);
	return {
		publicKey: keyPair.publicKey,
		privateKey: keyPair.privateKey,
		publicKeyBase64: bytesToBase64(raw),
	};
}

async function signBase64(
	privateKey: CryptoKey,
	bytes: Uint8Array,
): Promise<string> {
	const sig = await crypto.subtle.sign(
		{ name: "ECDSA", hash: "SHA-256" },
		privateKey,
		bytes as BufferSource,
	);
	return bytesToBase64(new Uint8Array(sig));
}

interface TestTrustMaterial {
	caPublicKeyBase64: string;
	certificate: {
		version: 1;
		subjectId: string;
		role: "server";
		publicKeyBase64: string;
		issuedAt: number;
		expiresAt: number;
		issuer: string;
		signatureBase64: string;
	};
	serverPrivateKey: CryptoKey;
}

async function createTestTrustMaterial(): Promise<TestTrustMaterial> {
	const ca = await generateTestKeyPair();
	const server = await generateTestKeyPair();
	const body = {
		version: 1 as const,
		subjectId: "kripto-server-dev-1",
		role: "server" as const,
		publicKeyBase64: server.publicKeyBase64,
		issuedAt: 1_767_225_600_000,
		expiresAt: 2_082_758_400_000,
		issuer: "Kripto Dev Root CA",
	};
	const signatureBase64 = await signBase64(
		ca.privateKey,
		buildCertificateSigningBytes(body),
	);
	return {
		caPublicKeyBase64: ca.publicKeyBase64,
		certificate: { ...body, signatureBase64 },
		serverPrivateKey: server.privateKey,
	};
}

class HandshakeMockSocket implements WebSocketLike {
	public readyState = 0;
	private readonly listeners = new Map<string, Set<(event: unknown) => void>>();
	private readonly orchestrator = new KeyExchangeOrchestrator();
	public readonly trustPromise: Promise<TestTrustMaterial>;
	private pendingServerState: unknown = null;
	private pendingMethod: KeyExchangeMethod | null = null;
	private pendingKeyGenMs = 0;
	private pendingServerPubBytes = 0;
	private pendingClientNonce: string | null = null;
	private pendingServerNonce: string | null = null;
	private pendingServerPublicKeyBase64: string | null = null;
	public serverSessionKey: Uint8Array | null = null;
	public readonly clientId: string;
	/** Set true to simulate a corrupted transcript signature. */
	public corruptTranscript = false;
	/** Set true to simulate swapping serverCert between round 1 and round 2. */
	public swapCertOnComplete = false;

	constructor(url: string, trustPromise?: Promise<TestTrustMaterial>) {
		const parsed = new URL(url);
		this.clientId = parsed.searchParams.get("clientId") ?? "client";
		this.trustPromise = trustPromise ?? createTestTrustMaterial();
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
		const trust = await this.trustPromise;
		let data: unknown = { ok: true };
		if (req.type === "session.profile") {
			data = {
				displayName: req.data.displayName,
				avatarUrl: req.data.avatarUrl ?? "",
				...(typeof req.data.publicKeyBase64 === "string"
					? { publicKeyBase64: req.data.publicKeyBase64 }
					: {}),
			};
		} else if (req.type === "session.set-mode") {
			data = { mode: req.data.mode };
		} else if (req.type === "handshake.server-key") {
			const method = req.data.method as KeyExchangeMethod;
			const started = performance.now();
			const init = await this.orchestrator.initServer(method);
			this.pendingKeyGenMs = performance.now() - started;
			this.pendingServerState = init.state;
			this.pendingMethod = method;
			this.pendingServerPubBytes = init.serverPublicKey.length;
			this.pendingClientNonce = String(req.data.clientNonce);
			this.pendingServerNonce = bytesToBase64(nodeRandomBytes(32));
			this.pendingServerPublicKeyBase64 = bytesToBase64(init.serverPublicKey);
			data = {
				method,
				serverPublicKey: this.pendingServerPublicKeyBase64,
				keyGenMs: this.pendingKeyGenMs,
				serverNonce: this.pendingServerNonce,
				serverCert: trust.certificate,
			};
		} else if (req.type === "handshake.complete") {
			const method = req.data.method as KeyExchangeMethod;
			const clientNonce = String(req.data.clientNonce);
			const clientPayloadBase64 = bytesToBase64(
				base64ToBytes(String(req.data.clientPayload)),
			);
			const clientPayload = base64ToBytes(clientPayloadBase64);
			let state = this.pendingServerState;
			let keyGenMs = this.pendingKeyGenMs;
			let serverPayload: Uint8Array | null = null;
			let serverPubBytes = this.pendingServerPubBytes;
			let serverNonce = this.pendingServerNonce;
			let serverPublicKeyBase64 = this.pendingServerPublicKeyBase64;

			if (!this.orchestrator.requiresServerKeyRound(method)) {
				const started = performance.now();
				const init = await this.orchestrator.initServer(method);
				keyGenMs = performance.now() - started;
				state = init.state;
				serverPayload = init.serverPublicKey;
				serverPubBytes = init.serverPublicKey.length;
				serverNonce = bytesToBase64(nodeRandomBytes(32));
				serverPublicKeyBase64 = bytesToBase64(init.serverPublicKey);
			} else if (this.pendingMethod !== method) {
				throw new Error("Unexpected server-key state mismatch");
			}
			if (this.orchestrator.requiresServerKeyRound(method)) {
				assert.equal(clientNonce, this.pendingClientNonce);
			}
			assert.ok(serverNonce && serverPublicKeyBase64);

			const started = performance.now();
			const rawSecret = await this.orchestrator.completeServer(
				method,
				clientPayload,
				state,
			);
			const salt = new Uint8Array(64);
			salt.set(base64ToBytes(clientNonce), 0);
			salt.set(base64ToBytes(serverNonce), 32);
			this.serverSessionKey = await this.orchestrator.deriveAesKey(
				rawSecret,
				salt,
				buildHkdfInfo(method, this.clientId),
			);
			const exchangeMs = performance.now() - started;

			const transcriptBytes = buildHandshakeTranscriptBytes({
				method,
				clientId: this.clientId,
				clientNonce,
				serverNonce,
				serverPublicKeyBase64,
				clientPayloadBase64,
				serverCertSignatureBase64: trust.certificate.signatureBase64,
			});
			let transcriptSignature = await signBase64(
				trust.serverPrivateKey,
				transcriptBytes,
			);
			if (this.corruptTranscript) {
				const corrupted = base64ToBytes(transcriptSignature);
				corrupted[0] = (corrupted[0] ?? 0) ^ 0xff;
				transcriptSignature = bytesToBase64(corrupted);
			}
			const responseCert = this.swapCertOnComplete
				? {
						...trust.certificate,
						issuedAt: trust.certificate.issuedAt - 1000,
					}
				: trust.certificate;
			data = {
				method,
				serverPayload:
					serverPayload === null ? null : bytesToBase64(serverPayload),
				keyGenMs,
				exchangeMs,
				packetBytes: serverPubBytes + clientPayload.byteLength,
				serverNonce,
				serverCert: responseCert,
				transcriptSignature,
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
		it(`completes ${method} signed handshake and derives identical 16-byte AES key`, async () => {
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

			const trust = await socket.trustPromise;
			const bridge = createKriptoCryptoBridge({
				trustedRootPublicKeyBase64: trust.caPublicKeyBase64,
			});
			const result = await bridge.handshake.startHandshake({
				method,
				rpc,
				clientId: socket.clientId,
			});

			assert.ok(socket.serverSessionKey);
			assert.equal(result.sessionKeyHex, bytesToHex(socket.serverSessionKey));
			assert.equal(result.metrics.method, method);
			assert.ok(result.metrics.packetBytes > 0);
			assert.equal(result.trust.subjectId, "kripto-server-dev-1");
			assert.equal(result.trust.issuer, "Kripto Dev Root CA");
			assert.match(result.trust.fingerprintHex, /^[0-9a-f]{64}$/);

			// Round-trip messages & chunks across MANUAL and LIBRARY engines (including cross-engine)
			const engines: AesEngine[] = ["MANUAL", "LIBRARY"];
			for (const encEngine of engines) {
				for (const decEngine of engines) {
					const messageId = `m-${method}-${encEngine}-${decEngine}`;
					const encryptedMsg = await bridge.messages.encryptMessage({
						plaintext: `Türkçe şifreli mesaj (${method} / ${encEngine}->${decEngine})`,
						mode: "SECURE",
						aesEngine: encEngine,
						messageId,
						roomId: "oda-1",
						from: socket.clientId,
					});
					assert.ok(encryptedMsg.nonce);
					assert.equal(typeof encryptedMsg.seq, "number");
					const decryptedMsg = await bridge.messages.decryptMessage({
						nonce: encryptedMsg.nonce,
						seq: encryptedMsg.seq,
						payload: encryptedMsg.payload,
						mode: "SECURE",
						aesEngine: decEngine,
						messageId,
						roomId: "oda-1",
						from: socket.clientId,
					});
					assert.equal(
						decryptedMsg,
						`Türkçe şifreli mesaj (${method} / ${encEngine}->${decEngine})`,
					);

					const chunk = new Uint8Array(1024).map((_, i) => (i * 17 + 9) & 0xff);
					const chunkIndex =
						encEngine === "MANUAL" && decEngine === "MANUAL" ? 0 : 1;
					const encChunk = await bridge.files.encryptChunk({
						chunk,
						mode: "SECURE",
						aesEngine: encEngine,
						transferId: `tr-${method}`,
						chunkIndex,
						roomId: "oda-1",
					});
					const decChunk = await bridge.files.decryptChunk({
						nonce: encChunk.nonce,
						seq: encChunk.seq,
						payloadBase64: encChunk.payloadBase64,
						mode: "SECURE",
						aesEngine: decEngine,
						transferId: `tr-${method}`,
						chunkIndex,
						roomId: "oda-1",
					});
					assert.deepEqual(decChunk, chunk);
				}
			}

			// Corrupt nonce must throw DECRYPT_FAILED
			const validMsg = await bridge.messages.encryptMessage({
				plaintext: "tamper test",
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-tamper",
				roomId: null,
				from: socket.clientId,
			});
			assert.ok(validMsg.nonce);
			const tamperedNonce = base64ToBytes(validMsg.nonce);
			tamperedNonce[11] = (tamperedNonce[11] ?? 0) ^ 0xff;
			await assert.rejects(() =>
				bridge.messages.decryptMessage({
					nonce: bytesToBase64(tamperedNonce),
					seq: validMsg.seq,
					payload: validMsg.payload,
					mode: "SECURE",
					aesEngine: "LIBRARY",
					messageId: "m-tamper",
					roomId: "",
					from: socket.clientId,
				}),
			);

			rpc.disconnect();
		});
	}

	it("rejects a corrupted transcript signature without installing a key", async () => {
		let latestSocket: HandshakeMockSocket | null = null;
		class TrackedSocket extends HandshakeMockSocket {
			constructor(url: string) {
				super(url);
				latestSocket = this;
				this.corruptTranscript = true;
			}
		}
		const rpc = new RpcSocket({ WebSocketImpl: TrackedSocket });
		const connectPromise = rpc.connect(
			"ws://relay.test/?clientId=client-corrupt",
		);
		assert.ok(latestSocket);
		const socket = latestSocket as HandshakeMockSocket;
		socket.simulateOpen();
		await connectPromise;

		const trust = await socket.trustPromise;
		const bridge = createKriptoCryptoBridge({
			trustedRootPublicKeyBase64: trust.caPublicKeyBase64,
		});
		await assert.rejects(
			bridge.handshake.startHandshake({
				method: "ECDH",
				rpc,
				clientId: socket.clientId,
			}),
			(error: unknown) => {
				assert.ok(error instanceof Error);
				assert.equal((error as { code?: string }).code, "INVALID_SIGNATURE");
				return true;
			},
		);
		await assert.rejects(
			bridge.messages.encryptMessage({
				plaintext: "x",
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-after-fail",
				roomId: null,
				from: socket.clientId,
			}),
			/el sıkışma tamamlanmalıdır/,
		);
		rpc.disconnect();
	});

	it("computes real SHA-256 digest via CipherEngine WebCrypto", async () => {
		const bridge = createKriptoCryptoBridge();
		const bytes = new Uint8Array(90_000).map((_, i) => (i * 11 + 3) & 0xff);
		const file = new File([bytes], "test.pdf", { type: "application/pdf" });
		const digest = await bridge.files.computeSha256(file);
		const expected = createHash("sha256").update(bytes).digest("hex");
		assert.equal(digest, expected);
	});

	it("skips redundant session.set-mode when rekeying an already-SECURE session", async () => {
		const trustMaterial = await createTestTrustMaterial();
		const trustPromise = Promise.resolve(trustMaterial);
		let latestSocket: HandshakeMockSocket | null = null;
		const sentTypes: string[] = [];

		class RecordingSocket extends HandshakeMockSocket {
			constructor(url: string) {
				super(url, trustPromise);
				latestSocket = this;
			}
			override send(data: string): void {
				const frame = JSON.parse(data) as { type?: string };
				if (frame.type) {
					sentTypes.push(frame.type);
				}
				super.send(data);
			}
		}

		const rpc = new RpcSocket({ WebSocketImpl: RecordingSocket });
		const connectPromise = rpc.connect("ws://relay.test/?clientId=rekey-1");
		assert.ok(latestSocket);
		(latestSocket as HandshakeMockSocket).simulateOpen();
		await connectPromise;

		const bridge = createKriptoCryptoBridge({
			trustedRootPublicKeyBase64: trustMaterial.caPublicKeyBase64,
		});

		// Initial startHandshake sends session.set-mode -> handshake.server-key -> handshake.complete
		await bridge.handshake.startHandshake({
			method: "KYBER-768",
			rpc,
			clientId: "rekey-1",
		});
		assert.deepEqual(sentTypes, [
			"session.set-mode",
			"handshake.server-key",
			"handshake.complete",
		]);

		// Rekey while already SECURE skips session.set-mode completely
		sentTypes.length = 0;
		await bridge.handshake.rekey({
			method: "KYBER-768",
			rpc,
			clientId: "rekey-1",
		});
		assert.deepEqual(sentTypes, ["handshake.server-key", "handshake.complete"]);

		rpc.disconnect();
	});
});

describe("FileTransferService active SHA-256 verification and file.available status", () => {
	it("marks file.available as pending, verifies matching SHA-256, and rejects mismatched SHA-256", async () => {
		const trustMaterial = await createTestTrustMaterial();
		const trustPromise = Promise.resolve(trustMaterial);
		let latestSocket: HandshakeMockSocket | null = null;
		class TrackedSocket extends HandshakeMockSocket {
			constructor(url: string) {
				super(url, trustPromise);
				latestSocket = this;
			}
		}
		const bridge2 = createKriptoCryptoBridge({
			trustedRootPublicKeyBase64: trustMaterial.caPublicKeyBase64,
		});
		const adapter2 = new WsRelayAdapter({
			cryptoBridge: bridge2,
			webSocketUrl: "ws://relay.test/",
			WebSocketImpl: TrackedSocket,
		});
		const events2: RelayPushEvent[] = [];
		adapter2.onEvent((e) => events2.push(e));
		const senderIdentity = await generateTestKeyPair();

		const connect2 = adapter2.connect({
			clientId: "receiver-1",
			displayName: "Alıcı",
			mode: "SECURE",
			method: "ECDH",
		});
		assert.ok(latestSocket);
		const socket2 = latestSocket as HandshakeMockSocket;
		socket2.simulateOpen();
		await connect2;
		assert.ok(socket2.serverSessionKey);
		const serverKey = socket2.serverSessionKey;

		const serverCipher = new CipherEngine("MANUAL");
		const fileBytes = new Uint8Array(2048).map((_, i) => (i * 7 + 1) & 0xff);
		const realSha = createHash("sha256").update(fileBytes).digest("hex");

		async function signedFields(transferId: string, fileName: string) {
			const authorSignatureBase64 = await signBase64(
				senderIdentity.privateKey,
				buildFileAuthorshipSigningBytes({
					transferId,
					roomId: "room-1",
					from: "sender-1",
					fileName,
					mimeType: "application/pdf",
					sizeBytes: fileBytes.length,
					totalChunks: 1,
					sha256: realSha,
				}),
			);
			return {
				from: "sender-1",
				senderPublicKeyBase64: senderIdentity.publicKeyBase64,
				authorSignatureBase64,
			};
		}

		let serverSeq = 0;
		async function encryptServerChunk(plain: Uint8Array, transferId: string) {
			const nonce = serverCipher.generateNonce();
			const aad = buildFileChunkAad({
				transferId,
				chunkIndex: 0,
				roomId: "room-1",
				seq: serverSeq,
			});
			const combined = await serverCipher.encrypt(
				plain,
				serverKey as Uint8Array,
				nonce,
				aad,
				"LIBRARY",
			);
			const seq = serverSeq;
			serverSeq += 1;
			return {
				nonce: bytesToBase64(nonce),
				seq,
				payload: bytesToBase64(combined),
			};
		}

		// 1. file.available emits status: "pending"
		socket2.simulatePush("file.available", {
			transferId: "tf-ok",
			roomId: "room-1",
			fromName: "Gönderen",
			fileName: "dokuman.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
			...(await signedFields("tf-ok", "dokuman.pdf")),
		});
		const avail = events2.find((e) => e.type === "file.available");
		assert.ok(avail && avail.type === "file.available");
		assert.equal(avail.transfer.status, "pending");

		// 2. Matching download succeeds
		const okDownload = adapter2.downloadFile("room-1", "tf-ok");
		const encOk = await encryptServerChunk(fileBytes, "tf-ok");
		socket2.simulatePush("file.start", {
			transferId: "tf-ok",
			roomId: "room-1",
			fileName: "dokuman.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
			...(await signedFields("tf-ok", "dokuman.pdf")),
		});
		socket2.simulatePush("file.chunk", {
			transferId: "tf-ok",
			roomId: "room-1",
			chunkIndex: 0,
			nonce: encOk.nonce,
			seq: encOk.seq,
			payload: encOk.payload,
		});
		socket2.simulatePush("file.end", { transferId: "tf-ok", sha256: realSha });

		const blob = await okDownload;
		assert.ok(blob);
		assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), fileBytes);

		// 3. Tampered payload / wrong SHA-256 rejects download with null Blob + errorReason
		const badDownload = adapter2.downloadFile("room-1", "tf-bad");
		const wrongBytes = new Uint8Array(fileBytes);
		wrongBytes[0] = (wrongBytes[0] ?? 0) ^ 0xff;
		const encBad = await encryptServerChunk(wrongBytes, "tf-bad");
		socket2.simulatePush("file.start", {
			transferId: "tf-bad",
			roomId: "room-1",
			fileName: "bozuk.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
			...(await signedFields("tf-bad", "bozuk.pdf")),
		});
		socket2.simulatePush("file.chunk", {
			transferId: "tf-bad",
			roomId: "room-1",
			chunkIndex: 0,
			nonce: encBad.nonce,
			seq: encBad.seq,
			payload: encBad.payload,
		});
		socket2.simulatePush("file.end", { transferId: "tf-bad", sha256: realSha });

		const badBlob = await badDownload;
		assert.equal(badBlob, null);
		const failEvent = events2.find(
			(e) => e.type === "file.complete" && e.transferId === "tf-bad",
		);
		assert.ok(failEvent && failEvent.type === "file.complete");
		assert.equal(failEvent.blob, null);
		assert.match(failEvent.errorReason ?? "", /SHA-256/);

		// 4. Missing authorship signature blocks the download by default
		const missingDownload = adapter2.downloadFile("room-1", "tf-missing");
		socket2.simulatePush("file.start", {
			transferId: "tf-missing",
			roomId: "room-1",
			from: "sender-1",
			fromName: "Gönderen",
			fileName: "imzasiz.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
		});
		assert.equal(await missingDownload, null);
		const missingEvent = events2.find(
			(e) =>
				e.type === "file.author-verification" && e.transferId === "tf-missing",
		);
		assert.ok(missingEvent && missingEvent.type === "file.author-verification");
		assert.equal(missingEvent.status, "missing");

		// 5. Malicious relay overriding file.complete sha256 with forged bytes must be rejected
		const overrideDownload = adapter2.downloadFile("room-1", "tf-override");
		const malwareBytes = new Uint8Array(fileBytes).fill(0xde);
		const malwareSha = createHash("sha256").update(malwareBytes).digest("hex");
		const encMalware = await encryptServerChunk(malwareBytes, "tf-override");
		socket2.simulatePush("file.start", {
			transferId: "tf-override",
			roomId: "room-1",
			fileName: "rapor.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
			...(await signedFields("tf-override", "rapor.pdf")),
		});
		socket2.simulatePush("file.chunk", {
			transferId: "tf-override",
			roomId: "room-1",
			chunkIndex: 0,
			nonce: encMalware.nonce,
			seq: encMalware.seq,
			payload: encMalware.payload,
		});
		socket2.simulatePush("file.end", {
			transferId: "tf-override",
			sha256: malwareSha,
		});
		assert.equal(await overrideDownload, null);
		const overrideFail = events2.find(
			(e) => e.type === "file.complete" && e.transferId === "tf-override",
		);
		assert.ok(overrideFail && overrideFail.type === "file.complete");
		assert.equal(overrideFail.blob, null);

		// 6. Malicious relay sending forged authorSignatureBase64 in a burst with chunk + end must be rejected
		const forgedDownload = adapter2.downloadFile("room-1", "tf-forged-burst");
		const encForged = await encryptServerChunk(fileBytes, "tf-forged-burst");
		const validFields = await signedFields("tf-forged-burst", "sahte.pdf");
		const badSigBytes = base64ToBytes(validFields.authorSignatureBase64);
		badSigBytes[0] = (badSigBytes[0] ?? 0) ^ 0xff;
		socket2.simulatePush("file.start", {
			transferId: "tf-forged-burst",
			roomId: "room-1",
			fileName: "sahte.pdf",
			mimeType: "application/pdf",
			sizeBytes: fileBytes.length,
			totalChunks: 1,
			sha256: realSha,
			mode: "SECURE",
			...validFields,
			authorSignatureBase64: bytesToBase64(badSigBytes),
		});
		socket2.simulatePush("file.chunk", {
			transferId: "tf-forged-burst",
			roomId: "room-1",
			chunkIndex: 0,
			nonce: encForged.nonce,
			seq: encForged.seq,
			payload: encForged.payload,
		});
		socket2.simulatePush("file.end", {
			transferId: "tf-forged-burst",
			sha256: realSha,
		});
		assert.equal(await forgedDownload, null);

		// 7. Malicious relay omitting file.start completely must be rejected (fail closed)
		const omittedDownload = adapter2.downloadFile("room-1", "tf-no-start");
		const encOmitted = await encryptServerChunk(fileBytes, "tf-no-start");
		socket2.simulatePush("file.chunk", {
			transferId: "tf-no-start",
			roomId: "room-1",
			chunkIndex: 0,
			nonce: encOmitted.nonce,
			seq: encOmitted.seq,
			payload: encOmitted.payload,
		});
		socket2.simulatePush("file.end", { transferId: "tf-no-start" });
		assert.equal(await omittedDownload, null);

		await adapter2.disconnect();
	});
});

describe("Malicious relay attacks against client crypto bridge", () => {
	it("rejects serverCert swap between round 1 and round 2 without installing a key", async () => {
		const trustMaterial = await createTestTrustMaterial();
		const trustPromise = Promise.resolve(trustMaterial);
		let latestSocket: HandshakeMockSocket | null = null;
		class SwappingSocket extends HandshakeMockSocket {
			constructor(url: string) {
				super(url, trustPromise);
				this.swapCertOnComplete = true;
				latestSocket = this;
			}
		}

		const rpc = new RpcSocket({
			WebSocketImpl: SwappingSocket,
		});
		const connectPromise = rpc.connect(
			"ws://relay.test/?clientId=client-swap&name=Tester",
		);
		assert.ok(latestSocket);
		(latestSocket as HandshakeMockSocket).simulateOpen();
		await connectPromise;

		const bridge = createKriptoCryptoBridge({
			trustedRootPublicKeyBase64: trustMaterial.caPublicKeyBase64,
		});
		await assert.rejects(
			() =>
				bridge.handshake.startHandshake({
					rpc,
					method: "RSA-2048",
					clientId: "client-swap",
				}),
			/sertifikası|doğrulanamadı/i,
		);
		await assert.rejects(() =>
			bridge.messages.encryptMessage({
				plaintext: "should fail without key",
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-swap",
				roomId: "room-1",
				from: "client-swap",
			}),
		);
		rpc.disconnect();
	});

	it("rejects server-to-client seq replay/reordering and nonce reuse, and clears seen nonces on rekey", async () => {
		const trustMaterial = await createTestTrustMaterial();
		const trustPromise = Promise.resolve(trustMaterial);
		let latestSocket: HandshakeMockSocket | null = null;
		class TrackedSocket extends HandshakeMockSocket {
			constructor(url: string) {
				super(url, trustPromise);
				latestSocket = this;
			}
		}

		const rpc = new RpcSocket({
			WebSocketImpl: TrackedSocket,
		});
		const connectPromise = rpc.connect(
			"ws://relay.test/?clientId=client-atk&name=Tester",
		);
		assert.ok(latestSocket);
		const socket = latestSocket as HandshakeMockSocket;
		socket.simulateOpen();
		await connectPromise;

		const bridge = createKriptoCryptoBridge({
			trustedRootPublicKeyBase64: trustMaterial.caPublicKeyBase64,
		});
		await bridge.handshake.startHandshake({
			rpc,
			method: "ECDH",
			clientId: "client-atk",
		});
		assert.ok(socket.serverSessionKey);
		const serverKey = socket.serverSessionKey;
		const serverCipher = new CipherEngine("LIBRARY");

		const reusedNonce = serverCipher.generateNonce();
		const reusedNonceB64 = bytesToBase64(reusedNonce);

		async function encryptMsg(text: string, seq: number, nonce: Uint8Array) {
			const aad = buildMessageAad({
				messageId: `m-${seq}`,
				roomId: "room-1",
				from: "peer-1",
				mode: "SECURE",
				seq,
			});
			const ct = await serverCipher.encrypt(
				new TextEncoder().encode(text),
				serverKey as Uint8Array,
				nonce,
				aad,
			);
			return bytesToBase64(ct);
		}

		// seq 0 succeeds
		const ct0 = await encryptMsg("first", 0, reusedNonce);
		assert.equal(
			await bridge.messages.decryptMessage({
				payload: ct0,
				nonce: reusedNonceB64,
				seq: 0,
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-0",
				roomId: "room-1",
				from: "peer-1",
			}),
			"first",
		);

		// Replayed seq 0 is rejected
		await assert.rejects(
			() =>
				bridge.messages.decryptMessage({
					payload: ct0,
					nonce: reusedNonceB64,
					seq: 0,
					mode: "SECURE",
					aesEngine: "LIBRARY",
					messageId: "m-0",
					roomId: "room-1",
					from: "peer-1",
				}),
			(err: unknown) => (err as { code?: string }).code === "DECRYPT_FAILED",
		);

		// Skipped seq 2 is rejected
		const freshNonce = serverCipher.generateNonce();
		const ct2 = await encryptMsg("skipped", 2, freshNonce);
		await assert.rejects(
			() =>
				bridge.messages.decryptMessage({
					payload: ct2,
					nonce: bytesToBase64(freshNonce),
					seq: 2,
					mode: "SECURE",
					aesEngine: "LIBRARY",
					messageId: "m-2",
					roomId: "room-1",
					from: "peer-1",
				}),
			(err: unknown) => (err as { code?: string }).code === "DECRYPT_FAILED",
		);

		// Reused nonce with valid incremented seq 1 is rejected without advancing recvSeq
		const ct1Reused = await encryptMsg("reused-nonce", 1, reusedNonce);
		await assert.rejects(
			() =>
				bridge.messages.decryptMessage({
					payload: ct1Reused,
					nonce: reusedNonceB64,
					seq: 1,
					mode: "SECURE",
					aesEngine: "LIBRARY",
					messageId: "m-1",
					roomId: "room-1",
					from: "peer-1",
				}),
			(err: unknown) => (err as { code?: string }).code === "DECRYPT_FAILED",
		);

		// Reused nonce on a file chunk with valid seq 1 is also rejected
		const chunkAad = buildFileChunkAad({
			transferId: "tf-nonce",
			chunkIndex: 0,
			roomId: "room-1",
			seq: 1,
		});
		const chunkCtReused = await serverCipher.encrypt(
			new Uint8Array([1, 2, 3]),
			serverKey,
			reusedNonce,
			chunkAad,
		);
		await assert.rejects(
			() =>
				bridge.files.decryptChunk({
					nonce: reusedNonceB64,
					seq: 1,
					payloadBase64: bytesToBase64(chunkCtReused),
					mode: "SECURE",
					aesEngine: "LIBRARY",
					transferId: "tf-nonce",
					chunkIndex: 0,
					roomId: "room-1",
				}),
			(err: unknown) => (err as { code?: string }).code === "DECRYPT_FAILED",
		);

		// Valid seq 1 with fresh nonce still succeeds (recvSeq did not advance on rejections)
		const ct1Fresh = await encryptMsg("fresh-ok", 1, freshNonce);
		assert.equal(
			await bridge.messages.decryptMessage({
				payload: ct1Fresh,
				nonce: bytesToBase64(freshNonce),
				seq: 1,
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-1",
				roomId: "room-1",
				from: "peer-1",
			}),
			"fresh-ok",
		);

		// After rekey, seen nonces and seq counters reset so a fresh session accepts seq 0
		await bridge.handshake.rekey({
			rpc,
			method: "ECDH",
			clientId: "client-atk",
		});
		assert.ok(socket.serverSessionKey);
		const newKey = socket.serverSessionKey;
		const rekeyAad = buildMessageAad({
			messageId: "m-rekey",
			roomId: "room-1",
			from: "peer-1",
			mode: "SECURE",
			seq: 0,
		});
		const rekeyCt = await serverCipher.encrypt(
			new TextEncoder().encode("after-rekey"),
			newKey,
			reusedNonce,
			rekeyAad,
		);
		assert.equal(
			await bridge.messages.decryptMessage({
				payload: bytesToBase64(rekeyCt),
				nonce: reusedNonceB64,
				seq: 0,
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-rekey",
				roomId: "room-1",
				from: "peer-1",
			}),
			"after-rekey",
		);

		rpc.disconnect();
	});
});
