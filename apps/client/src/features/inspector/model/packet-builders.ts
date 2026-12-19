import type { AesEngine, KeyExchangeMethod } from "@kripto/protocol";
import {
	buildFileChunkAadString,
	buildMessageAadString,
} from "@kripto/protocol";
import { KEY_EXCHANGE_SPECS } from "../../../lib/crypto-labels.ts";
import { utf8ByteLength } from "../../../lib/encoding.ts";
import { WS_FILE_CHUNK_SIZE_BYTES } from "../../../transport/file-transfer-service.ts";
import type {
	ChatMessage,
	FileTransferItem,
	HandshakeMetrics,
} from "../../../types/domain.ts";
import {
	bytesToBase64,
	bytesToHex,
	deriveDeterministicBytes,
} from "./crypto-sim.ts";
import type { InspectorPacket, PacketDirection } from "./types.ts";

const FILE_CHUNK_SIZE = WS_FILE_CHUNK_SIZE_BYTES;
const MAX_GENERATED_CIPHER_BYTES = 512;

export function buildHandshakePackets(params: {
	roomId: string;
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
	metrics: HandshakeMetrics | null;
	timestamp: number;
	clientId: string;
	clientName: string;
	handshakeCount: number;
}): InspectorPacket[] {
	const spec = KEY_EXCHANGE_SPECS[params.method];
	const resolvedMetrics: HandshakeMetrics = params.metrics ?? {
		method: params.method,
		keyGenMs: 0.18,
		exchangeMs: 0.32,
		packetBytes: spec.typicalPacketBytes,
	};

	const serverKeyPreviewBytes = deriveDeterministicBytes(
		`hs-server-key:${params.roomId}:${params.method}:${params.handshakeCount}`,
		params.method === "ECDH" ? 65 : 48,
	);
	const serverKeyB64 = bytesToBase64(serverKeyPreviewBytes);

	if (spec.rounds === 2) {
		const step1Envelope = JSON.stringify(
			{
				v: 1,
				kind: "res",
				re: `r-hs-${params.handshakeCount}a`,
				ok: true,
				data: {
					method: params.method,
					serverPublicKey: serverKeyB64,
					keyGenMs: resolvedMetrics.keyGenMs,
				},
			},
			null,
			2,
		);

		const step2Envelope = JSON.stringify(
			{
				v: 1,
				kind: "res",
				re: `r-hs-${params.handshakeCount}b`,
				ok: true,
				data: {
					method: params.method,
					serverPayload: null,
					exchangeMs: resolvedMetrics.exchangeMs,
					packetBytes: resolvedMetrics.packetBytes,
				},
			},
			null,
			2,
		);

		const step1Packet: InspectorPacket = {
			id: `hs-${params.roomId}-${params.handshakeCount}-1`,
			sourceEntryId: null,
			roomId: params.roomId,
			kind: "handshake",
			direction: "inbound",
			envelopeKind: "res",
			envelopeType: "handshake.server-key",
			timestamp: params.timestamp - 1,
			senderName: "Sunucu",
			mode: "SECURE",
			method: params.method,
			aesEngine: params.aesEngine,
			wireBytes: utf8ByteLength(step1Envelope),
			plaintextBytes: 0,
			ciphertextBytes: 0,
			nonceHex: null,
			nonceBase64: null,
			seq: null,
			tagHex: null,
			tagBase64: null,
			aadJson: null,
			gcmParts: null,
			ciphertextHex: null,
			ciphertextBase64: null,
			plaintextPreview: `${spec.standard} açık anahtar alındı`,
			wirePreview: serverKeyB64,
			envelopeJson: step1Envelope,
			handshakeMeta: {
				rounds: 2,
				keyGenMs: resolvedMetrics.keyGenMs,
				exchangeMs: resolvedMetrics.exchangeMs,
				packetBytes: resolvedMetrics.packetBytes,
				standard: spec.standard,
			},
		};

		const step2Packet: InspectorPacket = {
			id: `hs-${params.roomId}-${params.handshakeCount}-2`,
			sourceEntryId: null,
			roomId: params.roomId,
			kind: "handshake",
			direction: "inbound",
			envelopeKind: "res",
			envelopeType: "handshake.complete",
			timestamp: params.timestamp,
			senderName: params.clientName,
			mode: "SECURE",
			method: params.method,
			aesEngine: params.aesEngine,
			wireBytes: utf8ByteLength(step2Envelope),
			plaintextBytes: 0,
			ciphertextBytes: 0,
			nonceHex: null,
			nonceBase64: null,
			seq: null,
			tagHex: null,
			tagBase64: null,
			aadJson: null,
			gcmParts: null,
			ciphertextHex: null,
			ciphertextBase64: null,
			plaintextPreview: `HKDF-SHA256 ile 128-bit oturum anahtarı türetildi`,
			wirePreview: `${params.method} · ${resolvedMetrics.packetBytes} B`,
			envelopeJson: step2Envelope,
			handshakeMeta: {
				rounds: 2,
				keyGenMs: resolvedMetrics.keyGenMs,
				exchangeMs: resolvedMetrics.exchangeMs,
				packetBytes: resolvedMetrics.packetBytes,
				standard: spec.standard,
			},
		};

		return [step2Packet, step1Packet];
	}

	const completeEnvelope = JSON.stringify(
		{
			v: 1,
			kind: "res",
			re: `r-hs-${params.handshakeCount}`,
			ok: true,
			data: {
				method: params.method,
				serverPayload: serverKeyB64,
				keyGenMs: resolvedMetrics.keyGenMs,
				exchangeMs: resolvedMetrics.exchangeMs,
				packetBytes: resolvedMetrics.packetBytes,
			},
		},
		null,
		2,
	);

	return [
		{
			id: `hs-${params.roomId}-${params.handshakeCount}-1`,
			sourceEntryId: null,
			roomId: params.roomId,
			kind: "handshake",
			direction: "inbound",
			envelopeKind: "res",
			envelopeType: "handshake.complete",
			timestamp: params.timestamp,
			senderName: params.clientName,
			mode: "SECURE",
			method: params.method,
			aesEngine: params.aesEngine,
			wireBytes: utf8ByteLength(completeEnvelope),
			plaintextBytes: 0,
			ciphertextBytes: 0,
			nonceHex: null,
			nonceBase64: null,
			seq: null,
			tagHex: null,
			tagBase64: null,
			aadJson: null,
			gcmParts: null,
			ciphertextHex: null,
			ciphertextBase64: null,
			plaintextPreview: `1-RTT anahtar değişimi tamamlandı (${spec.standard})`,
			wirePreview: serverKeyB64,
			envelopeJson: completeEnvelope,
			handshakeMeta: {
				rounds: 1,
				keyGenMs: resolvedMetrics.keyGenMs,
				exchangeMs: resolvedMetrics.exchangeMs,
				packetBytes: resolvedMetrics.packetBytes,
				standard: spec.standard,
			},
		},
	];
}

export function buildMessagePacket(
	message: ChatMessage,
	context: {
		method: KeyExchangeMethod;
		defaultAesEngine: AesEngine;
		roomId: string;
	},
): InspectorPacket {
	const isSecure = message.mode === "SECURE";
	const direction: PacketDirection =
		message.from === "self" ? "outbound" : "inbound";
	const envelopeKind = direction === "outbound" ? "req" : "push";
	const envelopeType =
		direction === "outbound" ? "message.send" : "chat.message";
	const plaintextBytes = utf8ByteLength(message.text);
	const aesEngine = isSecure
		? (message.aesEngine ?? context.defaultAesEngine)
		: null;

	if (isSecure) {
		const seq = 0;
		const nonceBytes = deriveDeterministicBytes(`${message.id}:nonce`, 12);
		const nonceHex = bytesToHex(nonceBytes);
		const nonceBase64 = bytesToBase64(nonceBytes);
		const sampleLen = Math.min(plaintextBytes, MAX_GENERATED_CIPHER_BYTES);
		const cipherBytes = deriveDeterministicBytes(
			`${message.id}:${message.text}:ct`,
			sampleLen,
		);
		const tagBytes = deriveDeterministicBytes(`${message.id}:tag`, 16);
		const combined = new Uint8Array(
			cipherBytes.byteLength + tagBytes.byteLength,
		);
		combined.set(cipherBytes, 0);
		combined.set(tagBytes, cipherBytes.byteLength);
		const ciphertextHex = bytesToHex(cipherBytes);
		const ciphertextBase64 = bytesToBase64(combined);
		const tagHex = bytesToHex(tagBytes);
		const tagBase64 = bytesToBase64(tagBytes);
		const fromClientId = direction === "outbound" ? "self" : message.from;
		const aadJson = buildMessageAadString({
			messageId: message.id,
			roomId: context.roomId,
			from: fromClientId,
			mode: "SECURE",
			seq,
		});

		const envelopeObj =
			direction === "outbound"
				? {
						v: 1,
						kind: "req",
						id: `r-${message.id}`,
						type: "message.send",
						ts: message.timestamp,
						data: {
							messageId: message.id,
							to: null,
							mode: "SECURE",
							nonce: nonceBase64,
							seq,
							payload: ciphertextBase64,
						},
					}
				: {
						v: 1,
						kind: "push",
						type: "chat.message",
						ts: message.timestamp,
						data: {
							messageId: message.id,
							from: message.from,
							fromName: message.fromName,
							mode: "SECURE",
							nonce: nonceBase64,
							seq,
							payload: ciphertextBase64,
						},
					};

		const envelopeJson = JSON.stringify(envelopeObj, null, 2);

		return {
			id: `pkt-${message.id}`,
			sourceEntryId: message.id,
			roomId: context.roomId,
			kind: "message",
			direction,
			envelopeKind,
			envelopeType,
			timestamp: message.timestamp,
			senderName: message.fromName || "Kullanıcı",
			mode: "SECURE",
			method: context.method,
			aesEngine,
			wireBytes: utf8ByteLength(envelopeJson),
			plaintextBytes,
			ciphertextBytes: cipherBytes.byteLength,
			nonceHex,
			nonceBase64,
			seq,
			tagHex,
			tagBase64,
			aadJson,
			gcmParts: {
				nonceBytes: nonceBytes.byteLength,
				ciphertextBytes: cipherBytes.byteLength,
				tagBytes: tagBytes.byteLength,
			},
			ciphertextHex,
			ciphertextBase64,
			plaintextPreview: message.text,
			wirePreview: ciphertextBase64,
			envelopeJson,
		};
	}

	const envelopeObj =
		direction === "outbound"
			? {
					v: 1,
					kind: "req",
					id: `r-${message.id}`,
					type: "message.send",
					ts: message.timestamp,
					data: {
						messageId: message.id,
						to: null,
						mode: "INSECURE",
						nonce: null,
						seq: null,
						payload: message.text,
					},
				}
			: {
					v: 1,
					kind: "push",
					type: "chat.message",
					ts: message.timestamp,
					data: {
						messageId: message.id,
						from: message.from,
						fromName: message.fromName,
						mode: "INSECURE",
						nonce: null,
						seq: null,
						payload: message.text,
					},
				};

	const envelopeJson = JSON.stringify(envelopeObj, null, 2);

	return {
		id: `pkt-${message.id}`,
		sourceEntryId: message.id,
		roomId: context.roomId,
		kind: "message",
		direction,
		envelopeKind,
		envelopeType,
		timestamp: message.timestamp,
		senderName: message.fromName || "Kullanıcı",
		mode: "INSECURE",
		method: context.method,
		aesEngine: null,
		wireBytes: utf8ByteLength(envelopeJson),
		plaintextBytes,
		ciphertextBytes: 0,
		nonceHex: null,
		nonceBase64: null,
		seq: null,
		tagHex: null,
		tagBase64: null,
		aadJson: null,
		gcmParts: null,
		ciphertextHex: null,
		ciphertextBase64: null,
		plaintextPreview: message.text,
		wirePreview: message.text,
		envelopeJson,
	};
}

export function buildTransferPacket(
	transfer: FileTransferItem,
	context: {
		method: KeyExchangeMethod;
		defaultAesEngine: AesEngine;
		roomId: string;
	},
): InspectorPacket {
	const isSecure = transfer.mode === "SECURE";
	const direction: PacketDirection =
		transfer.from === "self" ? "outbound" : "inbound";
	const envelopeKind = direction === "outbound" ? "req" : "push";
	const envelopeType =
		direction === "outbound" ? "file.chunk" : "file.available";
	const totalChunks = Math.max(
		1,
		Math.ceil(transfer.sizeBytes / FILE_CHUNK_SIZE),
	);
	const firstChunkBytes = Math.min(transfer.sizeBytes, FILE_CHUNK_SIZE);
	const aesEngine = isSecure
		? (transfer.aesEngine ?? context.defaultAesEngine)
		: null;

	if (isSecure) {
		const seq = 0;
		const nonceBytes = deriveDeterministicBytes(
			`${transfer.transferId}:nonce`,
			12,
		);
		const nonceHex = bytesToHex(nonceBytes);
		const nonceBase64 = bytesToBase64(nonceBytes);
		const previewCipher = deriveDeterministicBytes(
			`${transfer.transferId}:${transfer.sha256}:chunk0`,
			48,
		);
		const tagBytes = deriveDeterministicBytes(`${transfer.transferId}:tag`, 16);
		const combined = new Uint8Array(
			previewCipher.byteLength + tagBytes.byteLength,
		);
		combined.set(previewCipher, 0);
		combined.set(tagBytes, previewCipher.byteLength);
		const ciphertextHex = bytesToHex(previewCipher);
		const ciphertextBase64 = bytesToBase64(combined);
		const tagHex = bytesToHex(tagBytes);
		const tagBase64 = bytesToBase64(tagBytes);
		const aadJson = buildFileChunkAadString({
			transferId: transfer.transferId,
			chunkIndex: 0,
			roomId: transfer.wireRoomId ?? context.roomId,
			seq,
		});

		const envelopeJson = JSON.stringify(
			{
				v: 1,
				kind: envelopeKind,
				...(envelopeKind === "req" ? { id: `r-${transfer.transferId}` } : {}),
				type: envelopeType,
				ts: transfer.timestamp,
				data: {
					transferId: transfer.transferId,
					fileName: transfer.fileName,
					mimeType: transfer.mimeType,
					sizeBytes: transfer.sizeBytes,
					totalChunks,
					chunkIndex: 0,
					sha256: transfer.sha256,
					mode: "SECURE",
					nonce: nonceBase64,
					seq,
					payload: `${ciphertextBase64}…`,
				},
			},
			null,
			2,
		);

		return {
			id: `pkt-${transfer.transferId}`,
			sourceEntryId: transfer.transferId,
			roomId: context.roomId,
			kind: "transfer",
			direction,
			envelopeKind,
			envelopeType,
			timestamp: transfer.timestamp,
			senderName: transfer.fromName || "Kullanıcı",
			mode: "SECURE",
			method: context.method,
			aesEngine,
			wireBytes:
				utf8ByteLength(envelopeJson) + Math.min(transfer.sizeBytes, 64),
			plaintextBytes: firstChunkBytes,
			ciphertextBytes: previewCipher.byteLength,
			nonceHex,
			nonceBase64,
			seq,
			tagHex,
			tagBase64,
			aadJson,
			gcmParts: {
				nonceBytes: nonceBytes.byteLength,
				ciphertextBytes: previewCipher.byteLength,
				tagBytes: tagBytes.byteLength,
			},
			ciphertextHex,
			ciphertextBase64,
			plaintextPreview: `${transfer.fileName} · ${totalChunks} parça (64 KB)`,
			wirePreview: `${ciphertextBase64}…`,
			envelopeJson,
			fileMeta: {
				fileName: transfer.fileName,
				mimeType: transfer.mimeType,
				sizeBytes: transfer.sizeBytes,
				chunkSize: FILE_CHUNK_SIZE,
				totalChunks,
				sha256: transfer.sha256,
				status: transfer.status,
				direction: transfer.direction,
			},
		};
	}

	const rawPreview = bytesToBase64(
		deriveDeterministicBytes(
			`${transfer.transferId}:${transfer.fileName}:plain`,
			36,
		),
	);

	const envelopeJson = JSON.stringify(
		{
			v: 1,
			kind: envelopeKind,
			...(envelopeKind === "req" ? { id: `r-${transfer.transferId}` } : {}),
			type: envelopeType,
			ts: transfer.timestamp,
			data: {
				transferId: transfer.transferId,
				fileName: transfer.fileName,
				mimeType: transfer.mimeType,
				sizeBytes: transfer.sizeBytes,
				totalChunks,
				chunkIndex: 0,
				sha256: transfer.sha256,
				mode: "INSECURE",
				nonce: null,
				seq: null,
				payload: `${rawPreview}…`,
			},
		},
		null,
		2,
	);

	return {
		id: `pkt-${transfer.transferId}`,
		sourceEntryId: transfer.transferId,
		roomId: context.roomId,
		kind: "transfer",
		direction,
		envelopeKind,
		envelopeType,
		timestamp: transfer.timestamp,
		senderName: transfer.fromName || "Kullanıcı",
		mode: "INSECURE",
		method: context.method,
		aesEngine: null,
		wireBytes: utf8ByteLength(envelopeJson),
		plaintextBytes: firstChunkBytes,
		ciphertextBytes: 0,
		nonceHex: null,
		nonceBase64: null,
		seq: null,
		tagHex: null,
		tagBase64: null,
		aadJson: null,
		gcmParts: null,
		ciphertextHex: null,
		ciphertextBase64: null,
		plaintextPreview: `${transfer.fileName} (şifresiz ham parça)`,
		wirePreview: `${transfer.fileName} — düz Base64 yük`,
		envelopeJson,
		fileMeta: {
			fileName: transfer.fileName,
			mimeType: transfer.mimeType,
			sizeBytes: transfer.sizeBytes,
			chunkSize: FILE_CHUNK_SIZE,
			totalChunks,
			sha256: transfer.sha256,
			status: transfer.status,
			direction: transfer.direction,
		},
	};
}

export function buildRoomPacketStream(params: {
	roomId: string;
	messages: readonly ChatMessage[];
	transfers: readonly FileTransferItem[];
	method: KeyExchangeMethod;
	defaultAesEngine: AesEngine;
	metrics: HandshakeMetrics | null;
	clientId: string;
	clientName: string;
	handshakeCount: number;
	lastHandshakeAt: number;
}): InspectorPacket[] {
	const handshakePackets = buildHandshakePackets({
		roomId: params.roomId,
		method: params.method,
		aesEngine: params.defaultAesEngine,
		metrics: params.metrics,
		timestamp: params.lastHandshakeAt,
		clientId: params.clientId,
		clientName: params.clientName,
		handshakeCount: params.handshakeCount,
	});

	const messagePackets = params.messages
		.filter((message) => !message.isSystem && message.text.trim().length > 0)
		.map((message) =>
			buildMessagePacket(message, {
				method: params.method,
				defaultAesEngine: params.defaultAesEngine,
				roomId: params.roomId,
			}),
		);

	const transferPackets = params.transfers.map((transfer) =>
		buildTransferPacket(transfer, {
			method: params.method,
			defaultAesEngine: params.defaultAesEngine,
			roomId: params.roomId,
		}),
	);

	return [...handshakePackets, ...messagePackets, ...transferPackets].sort(
		(a, b) => b.timestamp - a.timestamp,
	);
}
