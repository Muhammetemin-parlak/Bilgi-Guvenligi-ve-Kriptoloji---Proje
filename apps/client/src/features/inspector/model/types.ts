import type {
	AesEngine,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import type { FileTransferItem } from "../../../types/domain.ts";

export type InspectorTab = "stream" | "frame";
export type StreamFilter =
	| "all"
	| "messages"
	| "files"
	| "handshake"
	| "secure"
	| "insecure"
	| "errors";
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
	nonceBase64: string | null;
	seq: number | null;
	tagBase64: string | null;
	aadJson: string | null;
	gcmParts: GcmParts | null;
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
}

export type { KeyExchangeSpec } from "../../../lib/crypto-labels.ts";
