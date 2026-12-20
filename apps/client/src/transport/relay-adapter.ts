import type {
	AesEngine,
	KeyExchangeMethod,
	RoomPreviewResult,
	SecurityMode,
} from "@kripto/protocol";
import type {
	ChatMessage,
	CreateRoomInput,
	FileTransferItem,
	HandshakeMetrics,
	JoinRoomInput,
	RoomJoinCode,
	RoomMember,
	RoomSummary,
	SendFileInput,
	SendMessageInput,
	SessionStatus,
	UpdateRoomInput,
} from "../types/domain.ts";
import type { WireFrameEvent } from "./rpc-socket.ts";

export type RelayMode = "ws";

export interface RelayConnectParams {
	clientId: string;
	displayName: string;
	mode: SecurityMode;
	method: KeyExchangeMethod;
	avatarUrl?: string;
	/** Optional override; WS adapters fall back to `getWebSocketUrl()`. */
	url?: string;
	skipHandshake?: boolean;
	signal?: AbortSignal;
}

export interface RelayClientPresence {
	clientId: string;
	name: string;
	secure: boolean;
	method: KeyExchangeMethod | null;
	publicKeyBase64?: string;
}

export interface HistoryCursor {
	beforeTimestamp: number;
	beforeId: string;
}

export interface LoadHistoryOptions {
	limit?: number;
	cursor?: HistoryCursor;
	signal?: AbortSignal;
}

export type SendFileStatus = FileTransferItem["status"];

export interface SendFileCallbacks {
	onProgress?: (progress: number) => void;
	onStatusChange?: (status: SendFileStatus) => void;
	onChunk?: (chunkIndex: number, totalChunks: number) => void;
	signal?: AbortSignal;
}

export interface SendMessageWithAttachmentsInput {
	roomId: string;
	text: string;
	files: File[];
	mode: SecurityMode;
	aesEngine: AesEngine;
	to?: string | null;
}

export type RelayPushEvent =
	| { type: "clients.list"; clients: RelayClientPresence[] }
	| { type: "chat.message"; message: ChatMessage }
	| { type: "room.updated"; room: RoomSummary }
	| { type: "room.destroyed"; roomId: string; reason?: string }
	| { type: "room.members"; roomId: string; members: RoomMember[] }
	| { type: "file.start"; transfer: FileTransferItem }
	| {
			type: "file.chunk";
			transferId: string;
			chunkIndex: number;
			nonce: string | null;
			seq: number | null;
			chunk: Uint8Array;
	  }
	| {
			type: "file.author-verification";
			transferId: string;
			status: "verified" | "invalid" | "missing";
			errorReason?: string;
			senderFingerprintHex?: string;
	  }
	| {
			type: "file.complete";
			transferId: string;
			blob: Blob | null;
			sha256?: string;
			errorReason?: string;
	  }
	| { type: "file.available"; transfer: FileTransferItem };

/**
 * Transport/crypto boundary shared by the mock and live WebSocket adapters.
 *
 * Stores depend on this interface only, so Wave 2 can swap implementations
 * without importing transport internals.
 */
export interface RelayClientAdapter {
	getMode(): RelayMode;
	getStatus(): SessionStatus;
	getHandshakeMetrics?(): HandshakeMetrics | null;
	getSessionKeyHex?(): string | null;
	getServerTrust?(): import("./crypto-bridge.ts").ServerTrustInfo | null;
	getClientPublicKeyBase64?(): string | null;
	hasSessionKey?(): boolean;
	connect(params: RelayConnectParams): Promise<void>;
	disconnect(): Promise<void>;
	ensureHandshake?(method: KeyExchangeMethod): Promise<HandshakeMetrics>;
	rekey(method: KeyExchangeMethod): Promise<HandshakeMetrics>;
	updateProfile(input: {
		displayName?: string;
		avatarUrl?: string;
	}): Promise<void>;
	setSecurityMode(mode: SecurityMode): Promise<void>;
	setAesEngine(engine: AesEngine): Promise<void>;
	listRooms(): Promise<RoomSummary[]>;
	previewRoom(
		roomId: string,
		joinCode?: string | null,
	): Promise<RoomPreviewResult>;
	createRoom(input: CreateRoomInput): Promise<RoomSummary>;
	updateRoom(roomId: string, input: UpdateRoomInput): Promise<RoomSummary>;
	joinRoom(input: JoinRoomInput): Promise<void>;
	joinRoomByCode(joinCode: string): Promise<{
		roomId: string;
		room?: RoomSummary;
		members?: RoomMember[];
	}>;
	leaveRoom(roomId: string): Promise<void>;
	destroyRoom(roomId: string, reason?: string): Promise<void>;
	createJoinCode(roomId: string, ttlMs: number | null): Promise<RoomJoinCode>;
	revokeJoinCode(roomId: string, codeId: string): Promise<void>;
	kickMember(roomId: string, clientId: string): Promise<void>;
	banMember(roomId: string, clientId: string): Promise<void>;
	loadHistory(
		roomId: string,
		options?: LoadHistoryOptions,
	): Promise<{
		messages: ChatMessage[];
		hasMore: boolean;
		transfers: FileTransferItem[];
	}>;
	sendMessage(input: SendMessageInput): Promise<ChatMessage>;
	sendMessageWithAttachments(
		input: SendMessageWithAttachmentsInput,
	): Promise<{ message: ChatMessage; transfers: FileTransferItem[] }>;
	sendFile(
		input: SendFileInput,
		callbacks?: SendFileCallbacks,
	): Promise<FileTransferItem>;
	downloadFile(
		roomId: string,
		transferId: string,
		callbacks?: SendFileCallbacks,
	): Promise<Blob | null>;
	cancelTransfer(roomId: string, transferId: string): Promise<void>;
	onEvent(listener: (event: RelayPushEvent) => void): () => void;
	onWireFrame(listener: (event: WireFrameEvent) => void): () => void;
	onStatusChange(listener: (status: SessionStatus) => void): () => void;
}

let relayAdapter: RelayClientAdapter | null = null;
let relayAdapterFactory: (() => RelayClientAdapter) | null = null;

export function setRelayAdapterFactory(
	factory: (() => RelayClientAdapter) | null,
): void {
	relayAdapterFactory = factory;
}

// singleton instance of the relay adapter, created lazily on first use
export function getRelayAdapter(): RelayClientAdapter {
	if (relayAdapter) {
		return relayAdapter;
	}

	if (!relayAdapterFactory) {
		throw new Error(
			"Relay adaptörü yapılandırılmadı. Lütfen @kripto/client transport giriş noktasını içe aktarın.",
		);
	}

	relayAdapter = relayAdapterFactory();
	return relayAdapter;
}

export function getRelayMode(): RelayMode {
	return getRelayAdapter().getMode();
}

export function isRelayConnected(): boolean {
	return getRelayAdapter().getStatus() === "connected";
}

/**
 * Runs a fire-and-forget relay operation when the WebSocket transport is
 * connected. Errors are swallowed because local optimistic state is already
 * updated.
 */
export function syncRelay(
	operation: (adapter: RelayClientAdapter) => Promise<unknown>,
): void {
	const adapter = getRelayAdapter();
	if (adapter.getStatus() !== "connected") {
		return;
	}
	void operation(adapter).catch(() => {});
}
