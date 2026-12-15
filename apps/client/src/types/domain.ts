import type {
	AesEngine,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";

export type RoomVisibility = "public" | "private";

export type RoomBannerPreset = "indigo" | "emerald" | "amber" | "rose" | "sky";

export type SessionStatus =
	| "disconnected"
	| "connecting"
	| "handshaking"
	| "connected"
	| "error";

export interface RoomJoinCode {
	id: string;
	code: string;
	createdAt: number;
	expiresAt: number | null;
}

export interface TerminatedRoomRecord {
	roomId: string;
	roomName: string;
	reason: string;
	terminatedAt: number;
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

export interface RoomSummary {
	id: string;
	name: string;
	description?: string;
	banner?: RoomBannerPreset;
	bannerImageUrl?: string;
	visibility: RoomVisibility;
	mode: SecurityMode;
	ttlMs?: number | null;
	ownerId: string;
	bannedClientIds: string[];
	memberCount: number;
	joinCode?: string;
	joinCodes?: RoomJoinCode[];
	createdAt: number;
}

export interface RoomMember {
	clientId: string;
	name: string;
	avatarUrl?: string;
	secure: boolean;
	method: KeyExchangeMethod | null;
	online: boolean;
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
