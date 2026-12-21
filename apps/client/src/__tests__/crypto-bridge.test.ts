import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { base64ToBytes, bytesToBase64 } from "../lib/encoding.ts";
import { RpcSocket } from "../transport/rpc-socket.ts";
import { createPassthroughCryptoBridge } from "./test-crypto-bridge.ts";

const CRYPTO_BRIDGE_REQUIRED = /@kripto\/crypto köprüsü bağlı değil/;

function createBytes(size: number): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(size);
	for (let index = 0; index < size; index += 1) {
		bytes[index] = (index * 31 + 7) % 256;
	}
	return bytes;
}

describe("createPassthroughCryptoBridge", () => {
	it("passes INSECURE messages through without encryption", async () => {
		const bridge = createPassthroughCryptoBridge();

		const encrypted = await bridge.messages.encryptMessage({
			plaintext: "merhaba kriptoloji",
			mode: "INSECURE",
			aesEngine: "LIBRARY",
			messageId: "m-1",
			roomId: "oda-1",
			from: "client-a",
		});
		assert.deepEqual(encrypted, {
			nonce: null,
			seq: null,
			payload: "merhaba kriptoloji",
		});

		const decrypted = await bridge.messages.decryptMessage({
			nonce: encrypted.nonce,
			seq: encrypted.seq,
			payload: encrypted.payload,
			mode: "INSECURE",
			aesEngine: "LIBRARY",
			messageId: "m-1",
			roomId: "oda-1",
			from: "client-a",
		});
		assert.equal(decrypted, "merhaba kriptoloji");
	});

	it("passes INSECURE chunks through Base64 encoding and back", async () => {
		const bridge = createPassthroughCryptoBridge();
		const bytes = createBytes(70_000);

		const encrypted = await bridge.files.encryptChunk({
			chunk: bytes,
			mode: "INSECURE",
			aesEngine: "MANUAL",
			transferId: "tr-1",
			chunkIndex: 0,
			roomId: "oda-1",
		});
		assert.equal(encrypted.nonce, null);
		assert.equal(encrypted.seq, null);
		assert.equal(encrypted.payloadBase64, bytesToBase64(bytes));

		const decrypted = await bridge.files.decryptChunk({
			nonce: encrypted.nonce,
			seq: encrypted.seq,
			payloadBase64: encrypted.payloadBase64,
			mode: "INSECURE",
			aesEngine: "MANUAL",
			transferId: "tr-1",
			chunkIndex: 0,
			roomId: "oda-1",
		});
		assert.deepEqual(decrypted, bytes);
		assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
	});

	it("rejects SECURE message operations with a clear Turkish error", async () => {
		const bridge = createPassthroughCryptoBridge();

		await assert.rejects(
			bridge.messages.encryptMessage({
				plaintext: "gizli",
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-2",
				roomId: null,
				from: "client-a",
			}),
			(error: unknown) => {
				assert.ok(error instanceof Error);
				assert.match(error.message, CRYPTO_BRIDGE_REQUIRED);
				return true;
			},
		);

		await assert.rejects(
			bridge.messages.decryptMessage({
				nonce: "00112233",
				seq: 0,
				payload: "ZmFrZQ==",
				mode: "SECURE",
				aesEngine: "LIBRARY",
				messageId: "m-2",
				roomId: "",
				from: "client-a",
			}),
			CRYPTO_BRIDGE_REQUIRED,
		);
	});

	it("rejects SECURE file and handshake operations before @kripto/crypto is wired", async () => {
		const bridge = createPassthroughCryptoBridge();

		await assert.rejects(
			bridge.files.encryptChunk({
				chunk: createBytes(16),
				mode: "SECURE",
				aesEngine: "LIBRARY",
				transferId: "tr-2",
				chunkIndex: 0,
				roomId: null,
			}),
			CRYPTO_BRIDGE_REQUIRED,
		);

		await assert.rejects(
			bridge.files.decryptChunk({
				nonce: null,
				seq: null,
				payloadBase64: bytesToBase64(createBytes(16)),
				mode: "SECURE",
				aesEngine: "LIBRARY",
				transferId: "tr-2",
				chunkIndex: 0,
				roomId: "",
			}),
			CRYPTO_BRIDGE_REQUIRED,
		);

		const rpc = new RpcSocket();
		await assert.rejects(
			bridge.handshake.startHandshake({ method: "ECDH", rpc }),
			CRYPTO_BRIDGE_REQUIRED,
		);
		await assert.rejects(
			bridge.handshake.rekey({ method: "KYBER-768", rpc }),
			CRYPTO_BRIDGE_REQUIRED,
		);
	});

	it("rejects identity/signing in passthrough mode and fails verification closed", async () => {
		const bridge = createPassthroughCryptoBridge();
		await assert.rejects(
			bridge.identity.getPublicKeyBase64(),
			CRYPTO_BRIDGE_REQUIRED,
		);
		await assert.rejects(
			bridge.signatures.signBytes(new Uint8Array([1, 2, 3])),
			CRYPTO_BRIDGE_REQUIRED,
		);
		assert.equal(
			await bridge.signatures.verifyBytes(
				"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
				new Uint8Array([1]),
				"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
			),
			false,
		);
	});

	it("computes a valid 64-character hex SHA-256 digest via WebCrypto", async () => {
		const bridge = createPassthroughCryptoBridge();
		const bytes = createBytes(131_500);
		const file = new File([bytes], "buyuk.bin", {
			type: "application/octet-stream",
		});

		const digest = await bridge.files.computeSha256(file);
		const expected = createHash("sha256").update(bytes).digest("hex");

		assert.match(digest, /^[0-9a-f]{64}$/);
		assert.equal(digest, expected);
	});
});
