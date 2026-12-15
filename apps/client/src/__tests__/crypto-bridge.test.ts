import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
	base64ToBytes,
	bytesToBase64,
	createPassthroughCryptoBridge,
} from "../transport/crypto-bridge.ts";
import { RpcSocket } from "../transport/rpc-socket.ts";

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
		});
		assert.deepEqual(encrypted, {
			iv: null,
			payload: "merhaba kriptoloji",
		});

		const decrypted = await bridge.messages.decryptMessage({
			iv: encrypted.iv,
			payload: encrypted.payload,
			mode: "INSECURE",
			aesEngine: "LIBRARY",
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
		});
		assert.equal(encrypted.iv, null);
		assert.equal(encrypted.payloadBase64, bytesToBase64(bytes));

		const decrypted = await bridge.files.decryptChunk({
			iv: encrypted.iv,
			payloadBase64: encrypted.payloadBase64,
			mode: "INSECURE",
			aesEngine: "MANUAL",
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
			}),
			(error: unknown) => {
				assert.ok(error instanceof Error);
				assert.match(error.message, CRYPTO_BRIDGE_REQUIRED);
				return true;
			},
		);

		await assert.rejects(
			bridge.messages.decryptMessage({
				iv: "00112233",
				payload: "ZmFrZQ==",
				mode: "SECURE",
				aesEngine: "LIBRARY",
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
			}),
			CRYPTO_BRIDGE_REQUIRED,
		);

		await assert.rejects(
			bridge.files.decryptChunk({
				iv: null,
				payloadBase64: bytesToBase64(createBytes(16)),
				mode: "SECURE",
				aesEngine: "LIBRARY",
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
