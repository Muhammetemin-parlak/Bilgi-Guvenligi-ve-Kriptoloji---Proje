import type {
	AesEngine,
	KeyExchangeMethod,
	RoomBannerPreset,
	RoomJoinCode,
	RoomMember,
	RoomPreviewResult,
	RoomPreviewSummary,
	RoomSummary,
	RoomVisibility,
	SecurityMode,
} from "@kripto/protocol";

export type {
	RoomBannerPreset,
	RoomJoinCode,
	RoomMember,
	RoomPreviewResult,
	RoomPreviewSummary,
	RoomSummary,
	RoomVisibility,
};

export type SessionStatus =
	| "disconnected"
	| "connecting"
	| "handshaking"
	| "connected"
	| "error";

export interface TerminatedRoomRecord {
	roomId: string;
	roomName: string;
	reason: string;
	terminatedAt: number;
}

export interface KickedRoomRecord {
	roomId: string;
	roomName: string;
	kickedAt: number;
}

export interface UpdateRoomInput {
	name?: string;
	description?: string;
	mode?: SecurityMode;
	visibility?: RoomVisibility;
	banner?: RoomBannerPreset;
	bannerImageUrl?: string | null;
	ttlMs?: number | null;
}

export type SystemMessageTone = "info" | "success" | "warning" | "danger";

export interface ChatMessage {
	id: string;
	roomId: string;
	from: string;
	fromName: string;
	mode: SecurityMode;
	aesEngine?: AesEngine;
	text: string;
	attachmentIds?: string[];
	timestamp: number;
	status: "sending" | "sent" | "failed";
	errorReason?: string;
	isSystem?: boolean;
	systemTone?: SystemMessageTone;
}

export type TransferAuthorVerification =
	| "pending"
	| "verified"
	| "invalid"
	| "missing";

export interface FileTransferItem {
	transferId: string;
	roomId: string;
	from: string;
	fromName: string;
	fileName: string;
	mimeType: string;
	description?: string;
	sizeBytes: number;
	sha256: string;
	mode: SecurityMode;
	aesEngine?: AesEngine;
	direction: "upload" | "download";
	status: "pending" | "transferring" | "completed" | "failed";
	errorReason?: string;
	progress: number;
	timestamp: number;
	/** Author public key carried by `file.end` / `file.available` / history transfers. */
	senderPublicKeyBase64?: string | null;
	/** File authorship signature (64-byte P1363, Base64). */
	authorSignatureBase64?: string | null;
	/** SHA-256 fingerprint of `senderPublicKeyBase64`, when computed. */
	senderFingerprintHex?: string | null;
	/** Raw wire `roomId` used for signature/AAD binding ("" for direct transfers). */
	wireRoomId?: string;
	totalChunks?: number;
	authorVerification?: TransferAuthorVerification;
}

export type TimelineEntry =
	| { kind: "message"; id: string; timestamp: number; item: ChatMessage }
	| { kind: "transfer"; id: string; timestamp: number; item: FileTransferItem };

export interface HandshakeMetrics {
	method: KeyExchangeMethod;
	keyGenMs: number;
	exchangeMs: number;
	packetBytes: number;
}

export interface CreateRoomInput {
	id?: string;
	name: string;
	description?: string;
	visibility: RoomVisibility;
	mode: SecurityMode;
	banner?: RoomBannerPreset;
	bannerImageUrl?: string;
	ttlMs?: number | null;
}

export interface JoinRoomInput {
	roomId: string;
	joinCode?: string;
}

export interface SendMessageInput {
	messageId?: string;
	roomId: string;
	text: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
}

export interface SendFileInput {
	transferId?: string;
	roomId: string;
	file: File;
	description?: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
}

export type {
	HistoryCursor,
	LoadHistoryOptions,
	RelayClientAdapter,
	RelayClientPresence,
	RelayConnectParams,
	RelayMode,
	RelayPushEvent,
	SendFileCallbacks,
	SendFileStatus,
	SendMessageWithAttachmentsInput,
} from "../transport/relay-adapter.ts";
