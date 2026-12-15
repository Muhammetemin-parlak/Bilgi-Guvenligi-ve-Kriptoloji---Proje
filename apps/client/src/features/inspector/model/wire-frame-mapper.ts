import type {
	AesEngine,
	Envelope,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import { KEY_EXCHANGE_SPECS } from "../../../lib/crypto-labels.ts";
import {
	bytesToHex,
	tryBase64ToBytes,
	utf8ByteLength,
} from "../../../lib/encoding.ts";
import { WS_FILE_CHUNK_SIZE_BYTES } from "../../../transport/file-transfer-service.ts";
import { asKeyExchangeMethod, asRecord } from "../../../transport/parsers.ts";
import type { WireFrameEvent } from "../../../transport/rpc-socket.ts";
import type { CbcBlockInfo, InspectorPacket, PacketKind } from "./types.ts";

const MAX_VISIBLE_WIRE_BLOCKS = 16;

export interface WireFrameMapperOptions {
	roomId: string;
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
}

function readString(
	record: Record<string, unknown> | null,
	key: string,
): string | null {
	const value = record?.[key];
	return typeof value === "string" && value.length > 0 ? value : null;
}

function readNumber(
	record: Record<string, unknown> | null,
	key: string,
): number | null {
	const value = record?.[key];
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function buildWireCbcBlocks(cipherBytes: Uint8Array): CbcBlockInfo[] {
	if (cipherBytes.length === 0) {
		return [];
	}

	const totalBlocks = Math.ceil(cipherBytes.length / 16);
	const visibleCount = Math.min(totalBlocks, MAX_VISIBLE_WIRE_BLOCKS);
	const blocks: CbcBlockInfo[] = [];

	for (let index = 0; index < visibleCount; index += 1) {
		const offset = index * 16;
		const slice = cipherBytes.subarray(
			offset,
			Math.min(offset + 16, cipherBytes.length),
		);
		blocks.push({
			index,
			dataBytes: slice.length,
			paddingBytes: 0,
			paddingHexByte: null,
			cipherHexPreview: `${bytesToHex(slice.subarray(0, 4))}…`,
			isExtraPaddingBlock: false,
		});
	}

	return blocks;
}

function extractEnvelopeData(
	envelope: Envelope,
): Record<string, unknown> | null {
	if (envelope.kind === "res") {
		return envelope.ok ? asRecord(envelope.data) : null;
	}
	return asRecord(envelope.data);
}

function resolveEnvelopeType(
	envelope: Envelope,
	data: Record<string, unknown> | null,
): string {
	if (envelope.kind === "req" || envelope.kind === "push") {
		return envelope.type;
	}
	if (!envelope.ok) {
		return `res.error (${envelope.error.code})`;
	}
	if (readString(data, "serverPublicKey")) {
		return "handshake.server-key";
	}
	if (
		readString(data, "serverPayload") !== null ||
		readNumber(data, "exchangeMs") !== null
	) {
		return "handshake.complete";
	}
	if (readString(data, "transferId") || readString(data, "fileName")) {
		return "file.response";
	}
	return "res.ok";
}

function resolvePacketKind(
	envelopeType: string,
	data: Record<string, unknown> | null,
): PacketKind {
	if (
		envelopeType.startsWith("handshake") ||
		readString(data, "serverPublicKey") !== null ||
		readString(data, "serverPayload") !== null ||
		readString(data, "clientPayload") !== null ||
		readNumber(data, "exchangeMs") !== null
	) {
		return "handshake";
	}
	if (
		envelopeType.startsWith("file.") ||
		readString(data, "transferId") !== null ||
		readString(data, "fileName") !== null ||
		readNumber(data, "chunkIndex") !== null
	) {
		return "transfer";
	}
	return "message";
}

function resolveSecurityMode(
	kind: PacketKind,
	data: Record<string, unknown> | null,
	ivBase64: string | null,
): SecurityMode {
	const rawMode = data?.mode;
	if (rawMode === "SECURE" || rawMode === "INSECURE") {
		return rawMode;
	}
	if (kind === "handshake" || ivBase64 !== null) {
		return "SECURE";
	}
	return "INSECURE";
}

function formatEnvelopeJson(event: WireFrameEvent): string {
	try {
		return JSON.stringify(event.envelope, null, 2);
	} catch {
		return event.rawJson;
	}
}

function buildFileMeta(
	envelopeType: string,
	direction: "outbound" | "inbound",
	data: Record<string, unknown> | null,
): InspectorPacket["fileMeta"] {
	const fileName = readString(data, "fileName");
	if (!fileName) {
		return undefined;
	}

	const sizeBytes = Math.max(0, readNumber(data, "sizeBytes") ?? 0);
	const totalChunks = Math.max(
		1,
		readNumber(data, "totalChunks") ??
			Math.ceil(sizeBytes / WS_FILE_CHUNK_SIZE_BYTES),
	);
	const status =
		envelopeType === "file.complete" || envelopeType === "file.available"
			? "completed"
			: "transferring";

	return {
		fileName,
		mimeType: readString(data, "mimeType") ?? "application/octet-stream",
		sizeBytes,
		chunkSize: WS_FILE_CHUNK_SIZE_BYTES,
		totalChunks,
		sha256: readString(data, "sha256") ?? "",
		status,
		direction: direction === "outbound" ? "upload" : "download",
	};
}

export function wireFrameToInspectorPacket(
	event: WireFrameEvent,
	options: WireFrameMapperOptions,
): InspectorPacket {
	const { envelope } = event;
	const data = extractEnvelopeData(envelope);
	const envelopeType = resolveEnvelopeType(envelope, data);
	const kind = resolvePacketKind(envelopeType, data);
	const ivBase64 = readString(data, "iv");
	const mode = resolveSecurityMode(kind, data, ivBase64);
	const method = asKeyExchangeMethod(data?.method) ?? options.method;
	const wireBytes =
		event.byteLength > 0 ? event.byteLength : utf8ByteLength(event.rawJson);
	const envelopeJson = formatEnvelopeJson(event);
	const rawPayload = readString(data, "payload") ?? readString(data, "chunk");

	const sourceEntryId =
		readString(data, "messageId") ?? readString(data, "transferId");
	const senderName =
		readString(data, "fromName") ??
		readString(data, "from") ??
		(event.direction === "outbound" ? "Siz" : "Sunucu");

	const isSecurePayload = kind !== "handshake" && mode === "SECURE";
	const decodedIv =
		isSecurePayload && ivBase64 ? tryBase64ToBytes(ivBase64) : null;
	const ivHex = decodedIv ? bytesToHex(decodedIv) : null;

	const decodedCipher =
		isSecurePayload && rawPayload ? tryBase64ToBytes(rawPayload) : null;
	const ciphertextBase64 = isSecurePayload ? rawPayload : null;
	const ciphertextHex = decodedCipher ? bytesToHex(decodedCipher) : null;
	const ciphertextBytes = decodedCipher ? decodedCipher.length : 0;
	const cbcBlocks = decodedCipher ? buildWireCbcBlocks(decodedCipher) : [];

	const plaintextBytes =
		!isSecurePayload && kind !== "handshake" && rawPayload
			? utf8ByteLength(rawPayload)
			: 0;

	const fileMeta = buildFileMeta(envelopeType, event.direction, data);
	const spec = KEY_EXCHANGE_SPECS[method];
	const handshakeMeta =
		kind === "handshake"
			? {
					rounds: spec.rounds,
					keyGenMs: readNumber(data, "keyGenMs") ?? 0,
					exchangeMs: readNumber(data, "exchangeMs") ?? 0,
					packetBytes: readNumber(data, "packetBytes") ?? wireBytes,
					standard: spec.standard,
				}
			: undefined;

	let plaintextPreview: string;
	let wirePreview: string;

	if (envelope.kind === "res" && !envelope.ok) {
		plaintextPreview = `${envelope.error.code}: ${envelope.error.message}`;
		wirePreview = `${envelope.error.code} · ${envelope.error.message}`;
	} else if (kind === "handshake") {
		plaintextPreview =
			envelopeType === "handshake.server-key"
				? `${spec.standard} açık anahtar alındı`
				: `${method} anahtar değişimi (${envelopeType})`;
		wirePreview =
			readString(data, "serverPublicKey") ??
			readString(data, "serverPayload") ??
			readString(data, "clientPayload") ??
			`${method} · ${wireBytes} B`;
	} else if (kind === "transfer") {
		plaintextPreview = fileMeta
			? `${fileMeta.fileName} · ${fileMeta.totalChunks} parça (64 KB)`
			: `Dosya çerçevesi (${envelopeType})`;
		wirePreview = isSecurePayload
			? (ciphertextBase64 ?? `${envelopeType} · ${wireBytes} B`)
			: (rawPayload ??
				fileMeta?.fileName ??
				`${envelopeType} · ${wireBytes} B`);
	} else if (isSecurePayload) {
		plaintextPreview = "Şifreli WebSocket yükü (canlı yakalama)";
		wirePreview = ciphertextBase64 ?? `${envelopeType} · ${wireBytes} B`;
	} else {
		plaintextPreview = rawPayload ?? `${envelopeType} (${wireBytes} B)`;
		wirePreview = rawPayload ?? `${envelopeType} · ${wireBytes} B`;
	}

	return {
		id: `wire-${event.seq ?? event.timestamp}-${event.direction}-${event.id}`,
		sourceEntryId,
		roomId: readString(data, "roomId") ?? options.roomId,
		kind,
		direction: event.direction,
		envelopeKind: envelope.kind,
		envelopeType,
		timestamp: event.timestamp,
		senderName,
		mode,
		method,
		aesEngine: mode === "SECURE" ? options.aesEngine : null,
		wireBytes,
		plaintextBytes,
		paddingBytes: 0,
		paddingHexByte: null,
		ciphertextBytes,
		ivHex,
		ivBase64: isSecurePayload ? ivBase64 : null,
		ciphertextHex,
		ciphertextBase64,
		plaintextPreview,
		wirePreview,
		envelopeJson,
		cbcBlocks,
		fileMeta,
		handshakeMeta,
	};
}
