import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	ROOM_BANNER_PRESETS,
	ROOM_VISIBILITIES,
	type RoomBannerPreset,
	type RoomPreviewResult,
	type RoomPreviewSummary,
	type RoomVisibility,
	SECURITY_MODES,
	type SecurityMode,
} from "@kripto/protocol";
import type {
	ChatMessage,
	FileTransferItem,
	RoomJoinCode,
	RoomMember,
	RoomSummary,
} from "../types/domain.ts";
import type { RelayClientPresence } from "./relay-adapter.ts";

/**
 * Envelope payload parsers and primitive guards shared by the WebSocket
 * transport modules.
 *
 * Everything here is intentionally synchronous and side-effect free so the
 * adapter and the file-transfer service can validate untrusted JSON payloads
 * without dragging in the socket implementation.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asRecord(value: unknown): Record<string, unknown> | null {
	return isRecord(value) ? value : null;
}

export function asString(value: unknown, fallback = ""): string {
	return typeof value === "string" ? value : fallback;
}

export function asNumber(value: unknown, fallback = 0): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function asBoolean(value: unknown, fallback = false): boolean {
	return typeof value === "boolean" ? value : fallback;
}

export function asSecurityMode(
	value: unknown,
	fallback: SecurityMode,
): SecurityMode {
	return typeof value === "string" &&
		(SECURITY_MODES as readonly string[]).includes(value)
		? (value as SecurityMode)
		: fallback;
}

export function asAesEngine(value: unknown, fallback: AesEngine): AesEngine {
	return typeof value === "string" &&
		(AES_ENGINES as readonly string[]).includes(value)
		? (value as AesEngine)
		: fallback;
}

export function asKeyExchangeMethod(value: unknown): KeyExchangeMethod | null {
	return typeof value === "string" &&
		(KEY_EXCHANGE_METHODS as readonly string[]).includes(value)
		? (value as KeyExchangeMethod)
		: null;
}

export function createId(prefix: string): string {
	if (
		typeof globalThis.crypto !== "undefined" &&
		typeof globalThis.crypto.randomUUID === "function"
	) {
		return `${prefix}-${globalThis.crypto.randomUUID()}`;
	}
	return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createAbortError(message = "İşlem iptal edildi."): Error {
	const error = new Error(message);
	error.name = "AbortError";
	return error;
}

export function toErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : "Bilinmeyen bir hata oluştu.";
}

export function compact<T>(values: Array<T | null>): T[] {
	return values.filter((value): value is T => value !== null);
}

export function isRoomSummary(value: unknown): value is RoomSummary {
	const record = asRecord(value);
	return (
		record !== null &&
		typeof record.id === "string" &&
		typeof record.name === "string"
	);
}

/** Accepts either a bare room or a `{ room }` wrapper. */
export function parseRoomSummary(value: unknown): RoomSummary | null {
	if (isRoomSummary(value)) {
		return value;
	}
	const record = asRecord(value);
	const nested = record?.room;
	return isRoomSummary(nested) ? nested : null;
}

export function isRoomJoinCode(value: unknown): value is RoomJoinCode {
	const record = asRecord(value);
	return (
		record !== null &&
		typeof record.id === "string" &&
		typeof record.code === "string"
	);
}

/** Accepts either a bare join code or a `{ joinCode }` wrapper. */
export function parseRoomJoinCode(value: unknown): RoomJoinCode | null {
	if (isRoomJoinCode(value)) {
		return value;
	}
	const record = asRecord(value);
	const nested = record?.joinCode;
	return isRoomJoinCode(nested) ? nested : null;
}

export function parseRoomMember(value: unknown): RoomMember | null {
	const record = asRecord(value);
	if (!record) {
		return null;
	}
	const clientId = asString(record.clientId);
	if (!clientId) {
		return null;
	}
	const avatarUrl =
		typeof record.avatarUrl === "string" && record.avatarUrl.length > 0
			? record.avatarUrl
			: undefined;
	return {
		clientId,
		name: asString(record.name, clientId),
		...(avatarUrl ? { avatarUrl } : {}),
		secure: asBoolean(record.secure, false),
		method: asKeyExchangeMethod(record.method),
		online: asBoolean(record.online, true),
	};
}

export function parseClientPresence(
	value: unknown,
): RelayClientPresence | null {
	const record = asRecord(value);
	if (!record) {
		return null;
	}
	const clientId = asString(record.clientId);
	if (!clientId) {
		return null;
	}
	return {
		clientId,
		name: asString(record.name, clientId),
		secure: asBoolean(record.secure, false),
		method: asKeyExchangeMethod(record.method),
	};
}

export interface ParsedHistory {
	messages: ChatMessage[];
	hasMore: boolean;
	transfers: FileTransferItem[];
} /** Normalizes `chat.history` responses that may be a bare array or wrapper. */
export function parseHistory(value: unknown): ParsedHistory {
	if (Array.isArray(value)) {
		return { messages: value as ChatMessage[], hasMore: false, transfers: [] };
	}
	const record = asRecord(value);
	if (!record) {
		return { messages: [], hasMore: false, transfers: [] };
	}
	const rawMessages = Array.isArray(record.messages)
		? record.messages
		: Array.isArray(record.history)
			? record.history
			: [];
	return {
		messages: rawMessages as ChatMessage[],
		hasMore: asBoolean(record.hasMore, false),
		transfers: [],
	};
}

export interface RawHistoryMessage {
	id: string;
	roomId: string;
	from: string;
	fromName: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
	iv: string | null;
	payload: string;
	text?: string;
	timestamp: number;
	status: ChatMessage["status"];
}

export interface ParsedRawHistory {
	messages: RawHistoryMessage[];
	hasMore: boolean;
	transfers: FileTransferItem[];
}

export function parseRawHistory(
	value: unknown,
	defaults: ChatMessageDefaults,
): ParsedRawHistory {
	const record = asRecord(value);
	const rawMessages = Array.isArray(value)
		? value
		: Array.isArray(record?.messages)
			? record.messages
			: Array.isArray(record?.history)
				? record.history
				: [];
	const messages: RawHistoryMessage[] = rawMessages.map((entry) => {
		const item = asRecord(entry) ?? {};
		const mode = asSecurityMode(item.mode, defaults.mode);
		return {
			id: asString(item.id, asString(item.messageId, createId("hist"))),
			roomId: asString(item.roomId, defaults.roomId),
			from: asString(item.from, "unknown"),
			fromName: asString(item.fromName, asString(item.from, "Bilinmeyen")),
			mode,
			aesEngine: asAesEngine(item.aesEngine, defaults.aesEngine),
			iv: typeof item.iv === "string" ? item.iv : null,
			payload: asString(item.payload),
			...(typeof item.text === "string" ? { text: item.text } : {}),
			timestamp: asNumber(item.timestamp, Date.now()),
			status: "sent",
		};
	});

	const rawTransfers = Array.isArray(record?.transfers) ? record.transfers : [];
	const transfers: FileTransferItem[] = rawTransfers.map((entry) => ({
		...parseFileTransferItem(entry, defaults),
		direction: "download",
		status: "pending",
		progress: 0,
	}));

	return {
		messages,
		hasMore: asBoolean(record?.hasMore, false),
		transfers,
	};
}

function asRoomVisibility(value: unknown): RoomVisibility | undefined {
	return typeof value === "string" &&
		(ROOM_VISIBILITIES as readonly string[]).includes(value)
		? (value as RoomVisibility)
		: undefined;
}

function asRoomBannerPreset(value: unknown): RoomBannerPreset | undefined {
	return typeof value === "string" &&
		(ROOM_BANNER_PRESETS as readonly string[]).includes(value)
		? (value as RoomBannerPreset)
		: undefined;
}

function parseRoomPreviewSummary(
	value: unknown,
): RoomPreviewSummary | undefined {
	const record = asRecord(value);
	if (!record) {
		return undefined;
	}
	const id = asString(record.id);
	const name = asString(record.name);
	const visibility = asRoomVisibility(record.visibility);
	if (!id || !name || !visibility) {
		return undefined;
	}
	const description =
		typeof record.description === "string" ? record.description : undefined;
	const banner = asRoomBannerPreset(record.banner);
	const bannerImageUrl =
		typeof record.bannerImageUrl === "string"
			? record.bannerImageUrl
			: undefined;
	return {
		id,
		name,
		...(description ? { description } : {}),
		...(banner ? { banner } : {}),
		...(bannerImageUrl ? { bannerImageUrl } : {}),
		visibility,
		mode: asSecurityMode(record.mode, "SECURE"),
		memberCount: asNumber(record.memberCount, 0),
		createdAt: asNumber(record.createdAt, 0),
	};
}

export function parseRoomPreview(
	value: unknown,
	fallbackRoomId: string,
): RoomPreviewResult {
	const record = asRecord(value) ?? {};
	const visibility = asRoomVisibility(record.visibility);
	const room = parseRoomPreviewSummary(record.room);
	return {
		exists: asBoolean(record.exists, false),
		roomId: asString(record.roomId, fallbackRoomId),
		...(visibility ? { visibility } : {}),
		requiresCode: asBoolean(record.requiresCode, false),
		codeValid: asBoolean(record.codeValid, false),
		banned: asBoolean(record.banned, false),
		alreadyMember: asBoolean(record.alreadyMember, false),
		isOwner: asBoolean(record.isOwner, false),
		...(room ? { room } : {}),
	};
}

/** Normalizes the `clients.list` push payload into public presence entries. */
export function parseClientsListPush(value: unknown): RelayClientPresence[] {
	const data = asRecord(value);
	const rawClients = Array.isArray(value) ? value : data?.clients;
	return Array.isArray(rawClients)
		? compact(rawClients.map(parseClientPresence))
		: [];
}

/** Normalizes a `room.updated` push payload (bare or `{ room }` wrapped). */
export function parseRoomUpdatedPush(value: unknown): RoomSummary | null {
	const data = asRecord(value);
	if (!data) {
		return parseRoomSummary(value);
	}
	return parseRoomSummary(data.room ?? data);
}

export interface ParsedRoomDestroyed {
	roomId: string;
	reason?: string;
}

/** Normalizes a `room.destroyed` push payload. */
export function parseRoomDestroyedPush(value: unknown): ParsedRoomDestroyed {
	const data = asRecord(value) ?? {};
	const reason =
		typeof data.reason === "string" && data.reason.length > 0
			? data.reason
			: undefined;
	return {
		roomId: asString(data.roomId, asString(data.id)),
		...(reason ? { reason } : {}),
	};
}

export interface ParsedRoomMembers {
	roomId: string;
	members: RoomMember[];
}

/** Normalizes a `room.members` push payload. */
export function parseRoomMembersPush(value: unknown): ParsedRoomMembers {
	const data = asRecord(value) ?? {};
	const rawMembers = Array.isArray(data.members)
		? data.members
		: Array.isArray(data.clients)
			? data.clients
			: [];
	return {
		roomId: asString(data.roomId, asString(data.id)),
		members: compact(rawMembers.map(parseRoomMember)),
	};
}

/** Unwraps an optional `{ transfer }` wrapper from a file push payload. */
export function parseFilePushPayload(
	data: Record<string, unknown>,
): Record<string, unknown> {
	return asRecord(data.transfer) ?? data;
}

export interface ChatMessageDefaults {
	mode: SecurityMode;
	aesEngine: AesEngine;
	roomId: string;
}

export interface ParsedChatMessage {
	messageId: string;
	roomId: string;
	from: string;
	fromName: string;
	mode: SecurityMode;
	aesEngine: AesEngine;
	iv: string | null;
	payload: string;
	timestamp: number;
}

/** Parses a `chat.message` push frame before decryption. */
export function parseChatMessage(
	value: unknown,
	defaults: ChatMessageDefaults,
): ParsedChatMessage {
	const record = asRecord(value) ?? {};
	const mode = asSecurityMode(record.mode, defaults.mode);
	return {
		messageId: asString(record.messageId, createId("incoming")),
		roomId: asString(record.roomId, defaults.roomId),
		from: asString(record.from, "unknown"),
		fromName: asString(record.fromName, asString(record.from, "Bilinmeyen")),
		mode,
		aesEngine: asAesEngine(record.aesEngine, defaults.aesEngine),
		iv: typeof record.iv === "string" ? record.iv : null,
		payload: asString(record.payload),
		timestamp: asNumber(record.timestamp, asNumber(record.ts, Date.now())),
	};
}

export interface FileTransferDefaults {
	mode: SecurityMode;
	aesEngine: AesEngine;
	roomId: string;
}

/** Parses a `file.start` / `file.available` push frame into a transfer item. */
export function parseFileTransferItem(
	value: unknown,
	defaults: FileTransferDefaults,
): FileTransferItem {
	const data = asRecord(value) ?? {};
	const mode = asSecurityMode(data.mode, defaults.mode);
	const aesEngine = asAesEngine(data.aesEngine, defaults.aesEngine);
	const description =
		typeof data.description === "string" ? data.description : undefined;

	return {
		transferId: asString(data.transferId, createId("transfer")),
		roomId: asString(data.roomId, defaults.roomId),
		from: asString(data.from, "unknown"),
		fromName: asString(data.fromName, asString(data.from, "Bilinmeyen")),
		fileName: asString(data.fileName, "dosya"),
		mimeType: asString(data.mimeType, "application/octet-stream"),
		...(description ? { description } : {}),
		sizeBytes: asNumber(data.sizeBytes, 0),
		sha256: asString(data.sha256, ""),
		mode,
		...(mode === "SECURE" ? { aesEngine } : {}),
		direction: "download",
		status: "transferring",
		progress: 0,
		timestamp: asNumber(data.timestamp, Date.now()),
	};
}
