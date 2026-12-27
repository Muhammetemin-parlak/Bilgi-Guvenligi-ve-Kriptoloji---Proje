import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PROTOCOL_VERSION } from "@kripto/protocol";
import {
	filterPackets,
	splitGcmPayload,
	wireFrameToInspectorPacket,
} from "../features/inspector/model/packet-model.ts";
import { bytesToBase64 } from "../lib/encoding.ts";
import type { WireFrameEvent } from "../transport/rpc-socket.ts";

function makeWireFrame(
	overrides: Partial<WireFrameEvent> & Pick<WireFrameEvent, "envelope">,
): WireFrameEvent {
	const rawJson = JSON.stringify(overrides.envelope);
	return {
		id: overrides.id ?? "wf-1",
		seq: overrides.seq ?? 1,
		direction: overrides.direction ?? "outbound",
		timestamp: overrides.timestamp ?? 1_700_000_000_000,
		rawJson,
		byteLength: new TextEncoder().encode(rawJson).byteLength,
		envelope: overrides.envelope,
	};
}

describe("inspector packet-model", () => {
	it("splits GCM combined payload into ciphertext and 16-byte tag", () => {
		assert.equal(splitGcmPayload(new Uint8Array(15)), null);

		const combined = new Uint8Array(30);
		for (let i = 0; i < combined.length; i += 1) {
			combined[i] = i;
		}
		const split = splitGcmPayload(combined);
		assert.ok(split);
		assert.equal(split.ciphertext.byteLength, 14);
		assert.equal(split.tag.byteLength, 16);
		assert.equal(split.ciphertext[0], 0);
		assert.equal(split.tag[0], 14);
	});

	it("maps SECURE message wire frames with nonce, seq, tag, and canonical AAD", () => {
		const nonceBase64 = bytesToBase64(new Uint8Array(12).fill(0x11));
		const payloadBase64 = bytesToBase64(new Uint8Array(28).fill(0x22));
		const frame = makeWireFrame({
			direction: "outbound",
			envelope: {
				v: PROTOCOL_VERSION,
				kind: "req",
				id: "req-1",
				type: "message.send",
				ts: 1_700_000_000_000,
				data: {
					messageId: "m-1",
					roomId: "genel",
					mode: "SECURE",
					aesEngine: "MANUAL",
					nonce: nonceBase64,
					seq: 3,
					payload: payloadBase64,
				},
			},
		});

		const packet = wireFrameToInspectorPacket(frame, {
			roomId: "genel",
			method: "ECDH",
			aesEngine: "MANUAL",
			clientId: "client-a",
		});

		assert.equal(packet.kind, "message");
		assert.equal(packet.mode, "SECURE");
		assert.equal(packet.sourceEntryId, "m-1");
		assert.equal(packet.nonceBase64, nonceBase64);
		assert.equal(packet.seq, 3);
		assert.deepEqual(packet.gcmParts, {
			nonceBytes: 12,
			ciphertextBytes: 12,
			tagBytes: 16,
		});
		assert.ok(packet.tagBase64);
		assert.ok(packet.aadJson?.includes('"client-a"'));
		assert.ok(packet.aadJson?.includes('"genel"'));
	});

	it("maps INSECURE, file.chunk, handshake, and res.error frames and filters cleanly", () => {
		const baseOptions = {
			roomId: "genel",
			method: "KYBER-768" as const,
			aesEngine: "LIBRARY" as const,
			clientId: "client-a",
		};

		const insecurePacket = wireFrameToInspectorPacket(
			makeWireFrame({
				id: "wf-plain",
				direction: "inbound",
				envelope: {
					v: PROTOCOL_VERSION,
					kind: "push",
					type: "chat.message",
					ts: 1_700_000_001_000,
					data: {
						messageId: "m-plain",
						roomId: "genel",
						from: "client-b",
						fromName: "Ada",
						mode: "INSECURE",
						nonce: null,
						seq: null,
						payload: "Merhaba düz metin",
					},
				},
			}),
			baseOptions,
		);

		const chunkPacket = wireFrameToInspectorPacket(
			makeWireFrame({
				id: "wf-chunk",
				direction: "outbound",
				envelope: {
					v: PROTOCOL_VERSION,
					kind: "req",
					id: "req-chunk",
					type: "file.chunk",
					ts: 1_700_000_002_000,
					data: {
						transferId: "t-1",
						roomId: "genel",
						chunkIndex: 0,
						nonce: bytesToBase64(new Uint8Array(12).fill(0x33)),
						seq: 0,
						payload: bytesToBase64(new Uint8Array(40).fill(0x44)),
					},
				},
			}),
			baseOptions,
		);

		const handshakePacket = wireFrameToInspectorPacket(
			makeWireFrame({
				id: "wf-hs",
				direction: "inbound",
				envelope: {
					v: PROTOCOL_VERSION,
					kind: "res",
					re: "req-hs",
					ok: true,
					data: {
						method: "KYBER-768",
						serverPublicKey: "AAAA",
						keyGenMs: 1.2,
					},
				},
			}),
			baseOptions,
		);

		const errorPacket = wireFrameToInspectorPacket(
			makeWireFrame({
				id: "wf-err",
				direction: "inbound",
				envelope: {
					v: PROTOCOL_VERSION,
					kind: "res",
					re: "req-err",
					ok: false,
					error: {
						code: "DECRYPT_FAILED",
						message: "Etiket doğrulanamadı",
					},
				},
			}),
			baseOptions,
		);

		const all = [insecurePacket, chunkPacket, handshakePacket, errorPacket];
		assert.equal(insecurePacket.mode, "INSECURE");
		assert.equal(insecurePacket.gcmParts, null);
		assert.equal(chunkPacket.kind, "transfer");
		assert.equal(chunkPacket.mode, "SECURE");
		assert.ok(chunkPacket.aadJson?.includes('"file.chunk"'));
		assert.equal(handshakePacket.kind, "handshake");
		assert.equal(errorPacket.envelopeType, "res.error (DECRYPT_FAILED)");

		assert.equal(filterPackets(all, "messages").length, 1);
		assert.equal(filterPackets(all, "files").length, 1);
		assert.equal(filterPackets(all, "handshake").length, 1);
		assert.equal(filterPackets(all, "secure").length, 1);
		assert.equal(filterPackets(all, "errors").length, 1);
		assert.equal(filterPackets(all, "all", "Ada").length, 1);
		assert.equal(filterPackets(all, "all", "seq 0").length, 1);
	});
});
