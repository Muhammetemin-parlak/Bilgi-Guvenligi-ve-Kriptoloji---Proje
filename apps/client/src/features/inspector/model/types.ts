import type {
	AesEngine,
	ErrorCode,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import type { FileTransferItem } from "../../../types/domain.ts";

export type InspectorTab = "stream" | "frame";
export type StreamFilter = "all" | "secure" | "insecure" | "handshake";
export type PacketKind = "handshake" | "message" | "transfer";
export type PacketDirection = "outbound" | "inbound";

export interface GcmParts {
	nonceBytes: number;
	ciphertextBytes: number;
	tagBytes: number;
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
	ciphertextBytes: number;
	nonceHex: string | null;
	nonceBase64: string | null;
	seq: number | null;
	tagHex: string | null;
	tagBase64: string | null;
	aadJson: string | null;
	gcmParts: GcmParts | null;
	ciphertextHex: string | null;
	ciphertextBase64: string | null;
	plaintextPreview: string;
	wirePreview: string;
	envelopeJson: string;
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
	originalTagHex: string;
	tamperedTagHex: string;
	affectedPart: "tag" | "ciphertext";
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
