import type {
	AesEngine,
	ErrorCode,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import type { FileTransferItem } from "../../../types/domain.ts";

export type InspectorTab = "stream" | "frame" | "session";
export type StreamFilter = "all" | "secure" | "insecure" | "handshake";
export type PacketKind = "handshake" | "message" | "transfer";
export type PacketDirection = "outbound" | "inbound";

export interface CbcBlockInfo {
	index: number;
	dataBytes: number;
	paddingBytes: number;
	paddingHexByte: string | null;
	cipherHexPreview: string;
	isExtraPaddingBlock: boolean;
}

export interface InspectorPacket {
	id: string;
	sourceEntryId: string | null;
	roomId: string;
	kind: PacketKind;
	direction: PacketDirection;
	envelopeKind: "req" | "res" | "push";
	envelopeType: string;
	timestamp: number;
	senderName: string;
	mode: SecurityMode;
	method: KeyExchangeMethod;
	aesEngine: AesEngine | null;
	wireBytes: number;
	plaintextBytes: number;
	paddingBytes: number;
	paddingHexByte: string | null;
	ciphertextBytes: number;
	ivHex: string | null;
	ivBase64: string | null;
	ciphertextHex: string | null;
	ciphertextBase64: string | null;
	plaintextPreview: string;
	wirePreview: string;
	envelopeJson: string;
	cbcBlocks: CbcBlockInfo[];
	fileMeta?: {
		fileName: string;
		mimeType: string;
		sizeBytes: number;
		chunkSize: number;
		totalChunks: number;
		sha256: string;
		status: FileTransferItem["status"];
		direction: FileTransferItem["direction"];
	};
	handshakeMeta?: {
		rounds: 1 | 2;
		keyGenMs: number;
		exchangeMs: number;
		packetBytes: number;
		standard: string;
	};
}

export interface TamperSimulationResult {
	originalByteHex: string;
	tamperedByteHex: string;
	tamperedCiphertextHex: string;
	tamperedCiphertextBase64: string;
	affectedBlockIndex: number;
	errorCode: ErrorCode;
	explanation: string;
}

export interface StreamStats {
	totalCount: number;
	secureCount: number;
	insecureCount: number;
	handshakeCount: number;
	secureRatioPercent: number;
	totalWireBytes: number;
}

export type { KeyExchangeSpec } from "../../../lib/crypto-labels.ts";
