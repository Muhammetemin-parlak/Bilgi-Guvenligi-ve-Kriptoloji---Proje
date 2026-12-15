import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildHandshakePackets,
	buildMessagePacket,
	buildRoomPacketStream,
	buildTransferPacket,
	bytesToBase64,
	bytesToHex,
	computePkcs7Padding,
	computeStreamStats,
	filterPackets,
	getWiresharkFilterFromWsUrl,
	simulateCiphertextTamper,
} from "../features/inspector/model/packet-model.ts";
import type { ChatMessage, FileTransferItem } from "../types/domain.ts";

describe("inspector packet-model", () => {
	it("computes PKCS#7 padding for 13-byte, 16-byte exact, and UTF-8 multibyte inputs", () => {
		// Vector 2: 13 bytes -> 3 bytes pad (0x03) -> 16 bytes -> 1 block
		const pad13 = computePkcs7Padding(13);
		assert.deepEqual(pad13, {
			paddingBytes: 3,
			paddingHexByte: "0x03",
			ciphertextBytes: 16,
			blockCount: 1,
		});

		// Vector 3: 16 bytes exact -> full 16-byte extra block (0x10) -> 32 bytes -> 2 blocks
		const pad16 = computePkcs7Padding(16);
		assert.deepEqual(pad16, {
			paddingBytes: 16,
			paddingHexByte: "0x10",
			ciphertextBytes: 32,
			blockCount: 2,
		});

		// Turkish UTF-8 multibyte text ("Şifre" = 6 bytes in UTF-8)
		const utf8Bytes = new TextEncoder().encode("Şifre").length;
		assert.equal(utf8Bytes, 6);
		const padUtf8 = computePkcs7Padding(utf8Bytes);
		assert.equal(padUtf8.paddingBytes, 10);
		assert.equal(padUtf8.paddingHexByte, "0x0a");
		assert.equal(padUtf8.ciphertextBytes, 16);
	});

	it("encodes bytes to RFC 4648 Base64 and lowercase hex matching Vector 2 IV", () => {
		const ivBytes = new Uint8Array([
			0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb,
			0xcc, 0xdd, 0xee, 0xff,
		]);
		assert.equal(bytesToHex(ivBytes), "00112233445566778899aabbccddeeff");
		assert.equal(bytesToBase64(ivBytes), "ABEiM0RVZneImaq7zN3u/w==");
		assert.equal(bytesToBase64(new Uint8Array(0)), "");
	});

	it("builds SECURE and INSECURE message packets with Envelope v1 JSON", () => {
		const secureOutbound: ChatMessage = {
			id: "m-sec-1",
			roomId: "genel",
			from: "self",
			fromName: "Yiğit",
			mode: "SECURE",
			aesEngine: "MANUAL",
			text: "Merhaba Dunya",
			timestamp: 1_733_000_010_000,
			status: "sent",
		};

		const pktOut = buildMessagePacket(secureOutbound, {
			method: "ECDH",
			defaultAesEngine: "LIBRARY",
			roomId: "genel",
		});

		assert.equal(pktOut.direction, "outbound");
		assert.equal(pktOut.envelopeKind, "req");
		assert.equal(pktOut.envelopeType, "message.send");
		assert.equal(pktOut.aesEngine, "MANUAL");
		assert.equal(pktOut.plaintextBytes, 13);
		assert.equal(pktOut.paddingBytes, 3);
		assert.equal(pktOut.ciphertextBytes, 16);
		assert.equal(pktOut.ivHex?.length, 32);
		assert.equal(pktOut.cbcBlocks.length, 1);
		assert.equal(pktOut.cbcBlocks[0]?.paddingHexByte, "0x03");

		const parsedOut = JSON.parse(pktOut.envelopeJson) as {
			v: number;
			kind: string;
			type: string;
			data: { mode: string; iv: string; payload: string };
		};
		assert.equal(parsedOut.v, 1);
		assert.equal(parsedOut.kind, "req");
		assert.equal(parsedOut.type, "message.send");
		assert.equal(parsedOut.data.mode, "SECURE");
		assert.equal(parsedOut.data.iv, pktOut.ivBase64);

		const insecureInbound: ChatMessage = {
			id: "m-insec-1",
			roomId: "wireshark-test",
			from: "user-kerem",
			fromName: "Kerem",
			mode: "INSECURE",
			text: "Duz metin test",
			timestamp: 1_733_000_020_000,
			status: "sent",
		};

		const pktIn = buildMessagePacket(insecureInbound, {
			method: "ECDH",
			defaultAesEngine: "LIBRARY",
			roomId: "wireshark-test",
		});

		assert.equal(pktIn.direction, "inbound");
		assert.equal(pktIn.envelopeKind, "push");
		assert.equal(pktIn.envelopeType, "chat.message");
		assert.equal(pktIn.ivHex, null);
		assert.equal(pktIn.ivBase64, null);
		assert.equal(pktIn.paddingBytes, 0);
		assert.equal(pktIn.cbcBlocks.length, 0);
		assert.equal(pktIn.wirePreview, "Duz metin test");
	});

	it("builds file transfer packets with 64 KiB chunking and SHA-256 preservation", () => {
		const transfer: FileTransferItem = {
			transferId: "f-101",
			roomId: "genel",
			from: "user-ayse",
			fromName: "Ayşe",
			fileName: "rapor.pdf",
			mimeType: "application/pdf",
			sizeBytes: 180_400,
			sha256:
				"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
			mode: "SECURE",
			direction: "download",
			status: "completed",
			progress: 100,
			timestamp: 1_733_000_030_000,
		};

		const pkt = buildTransferPacket(transfer, {
			method: "KYBER-768",
			defaultAesEngine: "LIBRARY",
			roomId: "genel",
		});

		assert.equal(pkt.kind, "transfer");
		assert.equal(pkt.fileMeta?.chunkSize, 65_536);
		assert.equal(pkt.fileMeta?.totalChunks, 3);
		assert.equal(pkt.fileMeta?.sha256, transfer.sha256);
	});

	it("builds 1-RTT and 2-RTT handshake packets depending on method", () => {
		const ecdhPackets = buildHandshakePackets({
			roomId: "genel",
			method: "ECDH",
			aesEngine: "LIBRARY",
			metrics: {
				method: "ECDH",
				keyGenMs: 0.14,
				exchangeMs: 0.28,
				packetBytes: 130,
			},
			timestamp: 1_733_000_000_000,
			clientId: "c-1",
			clientName: "Yiğit",
			handshakeCount: 1,
		});
		assert.equal(ecdhPackets.length, 1);
		assert.equal(ecdhPackets[0]?.envelopeType, "handshake.complete");
		assert.equal(ecdhPackets[0]?.handshakeMeta?.rounds, 1);

		const kyberPackets = buildHandshakePackets({
			roomId: "genel",
			method: "KYBER-768",
			aesEngine: "LIBRARY",
			metrics: {
				method: "KYBER-768",
				keyGenMs: 0.21,
				exchangeMs: 0.34,
				packetBytes: 2272,
			},
			timestamp: 1_733_000_000_000,
			clientId: "c-1",
			clientName: "Yiğit",
			handshakeCount: 2,
		});
		assert.equal(kyberPackets.length, 2);
		assert.equal(kyberPackets[0]?.envelopeType, "handshake.complete");
		assert.equal(kyberPackets[1]?.envelopeType, "handshake.server-key");
		assert.equal(kyberPackets[0]?.handshakeMeta?.rounds, 2);
	});

	it("simulates 1-bit ciphertext tamper for SECURE packets and returns null for INSECURE", () => {
		const secureMsg: ChatMessage = {
			id: "m-tamper-1",
			roomId: "genel",
			from: "self",
			fromName: "Yiğit",
			mode: "SECURE",
			text: "0123456789abcdef",
			timestamp: 1_733_000_040_000,
			status: "sent",
		};
		const securePkt = buildMessagePacket(secureMsg, {
			method: "ECDH",
			defaultAesEngine: "LIBRARY",
			roomId: "genel",
		});

		const tamper = simulateCiphertextTamper(securePkt);
		assert.ok(tamper);
		assert.equal(tamper.errorCode, "DECRYPT_FAILED");
		assert.equal(tamper.affectedBlockIndex, 1);
		assert.notEqual(tamper.originalByteHex, tamper.tamperedByteHex);
		assert.notEqual(tamper.tamperedCiphertextHex, securePkt.ciphertextHex);
		assert.notEqual(
			tamper.tamperedCiphertextBase64,
			securePkt.ciphertextBase64,
		);

		const insecurePkt = buildMessagePacket(
			{ ...secureMsg, id: "m-tamper-2", mode: "INSECURE" },
			{ method: "ECDH", defaultAesEngine: "LIBRARY", roomId: "genel" },
		);
		assert.equal(simulateCiphertextTamper(insecurePkt), null);
	});

	it("filters packet stream, computes stats, and derives Wireshark filter", () => {
		const stream = buildRoomPacketStream({
			roomId: "genel",
			messages: [
				{
					id: "m-1",
					roomId: "genel",
					from: "self",
					fromName: "Yiğit",
					mode: "SECURE",
					text: "Şifreli mesaj",
					timestamp: 2000,
					status: "sent",
				},
				{
					id: "m-2",
					roomId: "genel",
					from: "user-2",
					fromName: "Ayşe",
					mode: "INSECURE",
					text: "Açık mesaj",
					timestamp: 3000,
					status: "sent",
				},
			],
			transfers: [],
			method: "ECDH",
			defaultAesEngine: "LIBRARY",
			metrics: null,
			clientId: "c-1",
			clientName: "Yiğit",
			handshakeCount: 1,
			lastHandshakeAt: 1000,
		});

		assert.equal(stream.length, 3);
		assert.equal(stream[0]?.timestamp, 3000);
		assert.equal(filterPackets(stream, "secure").length, 1);
		assert.equal(filterPackets(stream, "insecure").length, 1);
		assert.equal(filterPackets(stream, "handshake").length, 1);

		const stats = computeStreamStats(stream);
		assert.equal(stats.totalCount, 3);
		assert.equal(stats.secureCount, 1);
		assert.equal(stats.insecureCount, 1);
		assert.equal(stats.handshakeCount, 1);
		assert.equal(stats.secureRatioPercent, 50);

		assert.equal(
			getWiresharkFilterFromWsUrl("ws://localhost:3001"),
			"tcp.port == 3001 && websocket",
		);
		assert.equal(
			getWiresharkFilterFromWsUrl("ws://192.168.1.25:4500"),
			"tcp.port == 4500 && websocket",
		);
	});
});
