import type {
	AesEngine,
	KeyExchangeMethod,
	PushEnvelope,
	RoomPreviewResult,
	SecurityMode,
} from "@kripto/protocol";
import { assertBrowserCryptoSupport } from "../lib/browser-capabilities.ts";
import { getWebSocketUrl } from "../lib/ws-config.ts";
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
import {
	type CryptoBridge,
	createPassthroughCryptoBridge,
	type ServerTrustInfo,
} from "./crypto-bridge.ts";
import { FileTransferService } from "./file-transfer-service.ts";
import {
	asRecord,
	asString,
	createId,
	parseChatMessage,
	parseClientsListPush,
	parseFilePushPayload,
	parseRawHistory,
	parseRoomDestroyedPush,
	parseRoomJoinCode,
	parseRoomMembersPush,
	parseRoomPreview,
	parseRoomSummary,
	parseRoomUpdatedPush,
	toErrorMessage,
} from "./parsers.ts";
import type {
	LoadHistoryOptions,
	RelayClientAdapter,
	RelayConnectParams,
	RelayMode,
	RelayPushEvent,
	SendFileCallbacks,
	SendMessageWithAttachmentsInput,
} from "./relay-adapter.ts";
import {
	RpcSocket,
	type WebSocketLike,
	type WireFrameEvent,
} from "./rpc-socket.ts";

export interface WsRelayAdapterOptions {
	rpc?: RpcSocket;
	cryptoBridge?: CryptoBridge;
	webSocketUrl?: string;
	WebSocketImpl?: new (url: string) => WebSocketLike;
	requestTimeoutMs?: number;
	fileTransferTimeoutMs?: number;
}

function buildWebSocketUrl(
	baseUrl: string,
	clientId: string,
	name: string,
): string {
	const url = new URL(baseUrl);
	url.searchParams.set("clientId", clientId);
	url.searchParams.set("name", name);
	return url.toString();
}

/**
 * Live WebSocket transport for `RelayClientAdapter`.
 *
 * This class is a thin orchestrator: `RpcSocket` owns the Envelope v1
 * connection, `CryptoBridge` owns crypto, `parsers.ts` validates payloads, and
 * `FileTransferService` owns chunked file transfers.
 */
export class WsRelayAdapter implements RelayClientAdapter {
	private readonly rpc: RpcSocket;
	private readonly cryptoBridge: CryptoBridge;
	private readonly fileTransfers: FileTransferService;
	private readonly webSocketUrl?: string;
	private readonly requestTimeoutMs?: number;

	private statusValue: SessionStatus = "disconnected";
	private clientId = "";
	private displayName = "Misafir";
	private avatarUrl = "";
	private securityMode: SecurityMode = "INSECURE";
	private keyExchangeMethod: KeyExchangeMethod = "ECDH";
	private aesEngine: AesEngine = "LIBRARY";
	private sessionKeyHex: string | null = null;
	private metrics: HandshakeMetrics | null = null;
	private serverTrust: ServerTrustInfo | null = null;
	private clientPublicKeyBase64: string | null = null;
	private activeRoomId: string | null = null;

	private readonly eventListeners = new Set<(event: RelayPushEvent) => void>();
	private readonly wireFrameListeners = new Set<
		(event: WireFrameEvent) => void
	>();
	private readonly statusListeners = new Set<(status: SessionStatus) => void>();

	constructor(options: WsRelayAdapterOptions = {}) {
		this.cryptoBridge = options.cryptoBridge ?? createPassthroughCryptoBridge();
		this.webSocketUrl = options.webSocketUrl;
		this.requestTimeoutMs = options.requestTimeoutMs;
		this.rpc =
			options.rpc ??
			new RpcSocket({
				WebSocketImpl: options.WebSocketImpl,
				defaultTimeoutMs: options.requestTimeoutMs,
			});
		this.fileTransfers = new FileTransferService({
			rpc: this.rpc,
			cryptoBridge: this.cryptoBridge,
			fileTransferTimeoutMs: options.fileTransferTimeoutMs ?? 120_000,
			requestTimeoutMs: options.requestTimeoutMs,
			getDisplayName: () => this.displayName,
			getActiveRoomId: () => this.activeRoomId,
			getSecurityMode: () => this.securityMode,
			getAesEngine: () => this.aesEngine,
			getClientId: () => this.clientId,
			emitEvent: (event) => {
				this.emitEvent(event);
			},
		});

		this.rpc.onPush("*", (envelope) => {
			this.handlePush(envelope);
		});
		this.rpc.onWireFrame((event) => {
			this.emitWireFrame(event);
		});
		this.rpc.onStatusChange((status) => {
			if (status === "connecting" && this.statusValue !== "handshaking") {
				this.setStatus("connecting");
				return;
			}
			if (status === "closed" || status === "idle") {
				this.setStatus("disconnected");
			}
		});
	}

	public getMode(): RelayMode {
		return "ws";
	}

	public getStatus(): SessionStatus {
		return this.statusValue;
	}

	public getHandshakeMetrics(): HandshakeMetrics | null {
		return this.metrics;
	}

	public getSessionKeyHex(): string | null {
		return this.sessionKeyHex;
	}

	public getServerTrust(): ServerTrustInfo | null {
		return this.serverTrust;
	}

	public getClientPublicKeyBase64(): string | null {
		return this.clientPublicKeyBase64;
	}

	public hasSessionKey(): boolean {
		return this.sessionKeyHex !== null;
	}

	public getClientId(): string {
		return this.clientId;
	}

	public getKeyExchangeMethod(): KeyExchangeMethod {
		return this.keyExchangeMethod;
	}

	public async connect(params: RelayConnectParams): Promise<void> {
		assertBrowserCryptoSupport();
		if (
			this.statusValue === "connected" ||
			this.statusValue === "connecting" ||
			this.statusValue === "handshaking"
		) {
			throw new Error("Bağlantı zaten kurulmuş veya kuruluyor.");
		}

		this.clientId = params.clientId;
		this.displayName = params.displayName.trim() || params.clientId;
		this.avatarUrl = params.avatarUrl ?? "";
		this.securityMode = params.mode;
		this.keyExchangeMethod = params.method;
		this.setStatus("connecting");

		const baseUrl = params.url ?? this.webSocketUrl ?? getWebSocketUrl();
		const url = buildWebSocketUrl(baseUrl, params.clientId, this.displayName);

		try {
			await this.rpc.connect(url, {
				signal: params.signal,
				timeoutMs: this.requestTimeoutMs,
			});

			if (params.skipHandshake) {
				this.setStatus("connected");
				return;
			}

			try {
				this.clientPublicKeyBase64 =
					await this.cryptoBridge.identity.getPublicKeyBase64();
			} catch {
				this.clientPublicKeyBase64 = null;
			}
			await this.request("session.profile", {
				displayName: this.displayName,
				avatarUrl: this.avatarUrl,
				...(this.clientPublicKeyBase64
					? { publicKeyBase64: this.clientPublicKeyBase64 }
					: {}),
			});

			if (params.mode === "SECURE") {
				this.setStatus("handshaking");
				const result = await this.cryptoBridge.handshake.startHandshake({
					method: params.method,
					rpc: this.rpc,
					clientId: this.clientId,
					signal: params.signal,
				});
				this.sessionKeyHex = result.sessionKeyHex;
				this.metrics = result.metrics;
				this.serverTrust = result.trust ?? null;
			}

			this.setStatus("connected");
		} catch (error) {
			this.sessionKeyHex = null;
			this.metrics = null;
			this.serverTrust = null;
			this.rpc.disconnect();
			this.fileTransfers.dispose();
			this.setStatus("disconnected");
			throw error;
		}
	}

	public async disconnect(): Promise<void> {
		this.rpc.disconnect();
		this.fileTransfers.dispose();
		this.sessionKeyHex = null;
		this.metrics = null;
		this.serverTrust = null;
		this.clientPublicKeyBase64 = null;
		this.activeRoomId = null;
		this.setStatus("disconnected");
	}

	public async ensureHandshake(
		method: KeyExchangeMethod,
	): Promise<HandshakeMetrics> {
		if (
			this.sessionKeyHex !== null &&
			this.keyExchangeMethod === method &&
			this.metrics !== null
		) {
			return this.metrics;
		}
		this.setStatus("handshaking");
		try {
			const metrics = await this.rekey(method);
			this.setStatus("connected");
			return metrics;
		} catch (error) {
			this.setStatus(this.rpc.status === "open" ? "connected" : "disconnected");
			throw error;
		}
	}

	public async rekey(method: KeyExchangeMethod): Promise<HandshakeMetrics> {
		const result = await this.cryptoBridge.handshake.rekey({
			method,
			rpc: this.rpc,
			clientId: this.clientId,
		});
		this.keyExchangeMethod = method;
		this.sessionKeyHex = result.sessionKeyHex;
		this.metrics = result.metrics;
		this.serverTrust = result.trust ?? null;
		return result.metrics;
	}

	public async updateProfile(input: {
		displayName?: string;
		avatarUrl?: string;
	}): Promise<void> {
		if (input.displayName !== undefined) {
			this.displayName = input.displayName.trim() || this.displayName;
		}
		if (input.avatarUrl !== undefined) {
			this.avatarUrl = input.avatarUrl.trim();
		}

		if (this.rpc.status === "open") {
			await this.request("session.profile", {
				displayName: this.displayName,
				avatarUrl: this.avatarUrl,
				...(this.clientPublicKeyBase64
					? { publicKeyBase64: this.clientPublicKeyBase64 }
					: {}),
			});
		}
	}

	public async setSecurityMode(mode: SecurityMode): Promise<void> {
		this.securityMode = mode;
		if (this.rpc.status !== "open") {
			return;
		}
		if (mode === "INSECURE") {
			await this.request("session.set-mode", { mode: "INSECURE" });
			this.sessionKeyHex = null;
			this.serverTrust = null;
			return;
		}
		if (!this.hasSessionKey()) {
			await this.rekey(this.keyExchangeMethod);
		}
	}

	public async setAesEngine(engine: AesEngine): Promise<void> {
		this.aesEngine = engine;
	}

	public async listRooms(): Promise<RoomSummary[]> {
		const response = await this.request<
			RoomSummary[] | { rooms?: RoomSummary[] }
		>("room.list", {});
		return Array.isArray(response) ? response : (response.rooms ?? []);
	}

	public async previewRoom(
		roomId: string,
		joinCode?: string | null,
	): Promise<RoomPreviewResult> {
		const response = await this.request<unknown>("room.preview", {
			roomId,
			joinCode: joinCode ?? null,
		});
		return parseRoomPreview(response, roomId);
	}

	public async createRoom(input: CreateRoomInput): Promise<RoomSummary> {
		const response = await this.request<RoomSummary | { room?: RoomSummary }>(
			"room.create",
			input,
		);
		const room = parseRoomSummary(response);
		if (!room) {
			throw new Error("Sunucudan geçerli bir oda yanıtı alınamadı.");
		}
		return room;
	}

	public async updateRoom(
		roomId: string,
		input: UpdateRoomInput,
	): Promise<RoomSummary> {
		const response = await this.request<RoomSummary | { room?: RoomSummary }>(
			"room.update",
			{ roomId, ...input },
		);
		const room = parseRoomSummary(response);
		if (!room) {
			throw new Error("Sunucudan geçerli bir oda yanıtı alınamadı.");
		}
		return room;
	}

	public async joinRoom(input: JoinRoomInput): Promise<void> {
		const response = await this.request<{
			roomId?: string;
			room?: unknown;
			members?: unknown;
		}>("room.join", {
			roomId: input.roomId,
			joinCode: input.joinCode ?? null,
		});
		this.activeRoomId = asString(response?.roomId, input.roomId);
		const room = parseRoomSummary(response?.room);
		if (room) {
			this.emitEvent({ type: "room.updated", room });
		}
		if (Array.isArray(response?.members)) {
			this.emitEvent({
				type: "room.members",
				...parseRoomMembersPush({
					roomId: this.activeRoomId,
					members: response.members,
				}),
			});
		}
	}

	public async joinRoomByCode(joinCode: string): Promise<{
		roomId: string;
		room?: RoomSummary;
		members?: RoomMember[];
	}> {
		const response = await this.request<{
			roomId?: string;
			room?: unknown;
			members?: unknown;
		}>("room.join", {
			joinCode,
		});
		const roomId = asString(response?.roomId);
		if (!roomId) {
			throw new Error("Katılım kodu yanıtı geçersiz.");
		}
		this.activeRoomId = roomId;
		const room = parseRoomSummary(response?.room) ?? undefined;
		const members = Array.isArray(response?.members)
			? parseRoomMembersPush({ roomId, members: response.members }).members
			: undefined;
		if (room) {
			this.emitEvent({ type: "room.updated", room });
		}
		if (members) {
			this.emitEvent({ type: "room.members", roomId, members });
		}
		return {
			roomId,
			...(room ? { room } : {}),
			...(members ? { members } : {}),
		};
	}

	public async leaveRoom(roomId: string): Promise<void> {
		await this.request("room.leave", { roomId });
		if (this.activeRoomId === roomId) {
			this.activeRoomId = null;
		}
	}

	public async destroyRoom(roomId: string, reason?: string): Promise<void> {
		await this.request("room.destroy", { roomId, reason: reason ?? null });
		if (this.activeRoomId === roomId) {
			this.activeRoomId = null;
		}
	}

	public async createJoinCode(
		roomId: string,
		ttlMs: number | null,
	): Promise<RoomJoinCode> {
		const response = await this.request<
			RoomJoinCode | { joinCode?: RoomJoinCode }
		>("room.code.create", { roomId, ttlMs });
		const joinCode = parseRoomJoinCode(response);
		if (!joinCode) {
			throw new Error("Sunucudan geçerli bir katılım kodu alınamadı.");
		}
		return joinCode;
	}

	public async revokeJoinCode(roomId: string, codeId: string): Promise<void> {
		await this.request("room.code.revoke", { roomId, codeId });
	}

	public async kickMember(roomId: string, clientId: string): Promise<void> {
		await this.request("room.kick", { roomId, clientId });
	}

	public async banMember(roomId: string, clientId: string): Promise<void> {
		await this.request("room.ban", { roomId, clientId });
	}

	public async loadHistory(
		roomId: string,
		options: LoadHistoryOptions = {},
	): Promise<{
		messages: ChatMessage[];
		hasMore: boolean;
		transfers: FileTransferItem[];
	}> {
		const cursor = options.cursor;
		const response = await this.request<unknown>(
			"chat.history",
			{
				roomId,
				limit: options.limit ?? 50,
				beforeTimestamp: cursor?.beforeTimestamp ?? null,
				beforeId: cursor?.beforeId ?? null,
			},
			{ signal: options.signal },
		);
		const parsed = parseRawHistory(response, {
			mode: this.securityMode,
			aesEngine: this.aesEngine,
			roomId,
		});

		const messages: ChatMessage[] = [];
		for (const item of parsed.messages) {
			if (
				item.mode === "SECURE" &&
				item.nonce !== null &&
				item.payload.length > 0
			) {
				let text = "";
				let status: ChatMessage["status"] = "sent";
				let errorReason: string | undefined;
				try {
					text = await this.cryptoBridge.messages.decryptMessage({
						nonce: item.nonce,
						seq: item.seq,
						payload: item.payload,
						mode: "SECURE",
						aesEngine: item.aesEngine,
						messageId: item.id,
						roomId: item.roomId,
						from: item.from,
						history: true,
					});
				} catch (error) {
					status = "failed";
					text = "";
					errorReason = toErrorMessage(error);
				}
				messages.push({
					id: item.id,
					roomId: item.roomId,
					from: item.from,
					fromName: item.fromName,
					mode: item.mode,
					aesEngine: item.aesEngine,
					text,
					timestamp: item.timestamp,
					status,
					...(errorReason ? { errorReason } : {}),
				});
			} else {
				messages.push({
					id: item.id,
					roomId: item.roomId,
					from: item.from,
					fromName: item.fromName,
					mode: item.mode,
					...(item.mode === "SECURE" ? { aesEngine: item.aesEngine } : {}),
					text: item.text ?? item.payload,
					timestamp: item.timestamp,
					status: item.status,
				});
			}
		}

		for (const transfer of parsed.transfers) {
			transfer.wireRoomId = transfer.roomId;
			await this.fileTransfers
				.verifyIncomingAuthorship(transfer)
				.catch(() => "missing" as const);
		}

		return {
			messages,
			hasMore: parsed.hasMore,
			transfers: parsed.transfers,
		};
	}

	public async sendMessage(input: SendMessageInput): Promise<ChatMessage> {
		const messageId = input.messageId ?? createId("m");
		const encrypted = await this.cryptoBridge.messages.encryptMessage({
			plaintext: input.text,
			mode: input.mode,
			aesEngine: input.aesEngine,
			messageId,
			roomId: input.roomId ?? null,
			from: this.clientId,
		});

		const timestamp = Date.now();
		await this.request("message.send", {
			messageId,
			to: null,
			roomId: input.roomId,
			mode: input.mode,
			...(input.mode === "SECURE" ? { aesEngine: input.aesEngine } : {}),
			nonce: encrypted.nonce,
			seq: encrypted.seq,
			payload: encrypted.payload,
		});

		return this.createSelfMessage(
			messageId,
			input.roomId,
			input.text,
			input.mode,
			input.aesEngine,
			timestamp,
		);
	}

	public async sendMessageWithAttachments(
		input: SendMessageWithAttachmentsInput,
	): Promise<{ message: ChatMessage; transfers: FileTransferItem[] }> {
		const transfers: FileTransferItem[] = [];
		for (const file of input.files) {
			transfers.push(
				await this.sendFile({
					roomId: input.roomId,
					file,
					mode: input.mode,
					aesEngine: input.aesEngine,
				}),
			);
		}

		const attachmentIds = transfers.map((item) => item.transferId);
		const hasText = input.text.trim().length > 0 || input.files.length === 0;
		const message = hasText
			? await this.sendMessage({
					roomId: input.roomId,
					text: input.text,
					mode: input.mode,
					aesEngine: input.aesEngine,
				})
			: this.createSelfMessage(
					createId("m"),
					input.roomId,
					"",
					input.mode,
					input.aesEngine,
					Date.now(),
				);

		return {
			message: {
				...message,
				...(attachmentIds.length > 0 ? { attachmentIds } : {}),
			},
			transfers,
		};
	}

	public sendFile(
		input: SendFileInput,
		callbacks?: SendFileCallbacks,
	): Promise<FileTransferItem> {
		return this.fileTransfers.uploadFile(input, callbacks);
	}

	public downloadFile(
		roomId: string,
		transferId: string,
		callbacks?: SendFileCallbacks,
	): Promise<Blob | null> {
		return this.fileTransfers.startDownload(roomId, transferId, callbacks);
	}

	public cancelTransfer(roomId: string, transferId: string): Promise<void> {
		return this.fileTransfers.cancelTransfer(roomId, transferId);
	}

	public onEvent(listener: (event: RelayPushEvent) => void): () => void {
		this.eventListeners.add(listener);
		return () => {
			this.eventListeners.delete(listener);
		};
	}

	public onWireFrame(listener: (event: WireFrameEvent) => void): () => void {
		this.wireFrameListeners.add(listener);
		return () => {
			this.wireFrameListeners.delete(listener);
		};
	}

	public onStatusChange(listener: (status: SessionStatus) => void): () => void {
		this.statusListeners.add(listener);
		return () => {
			this.statusListeners.delete(listener);
		};
	}

	private request<TRes = unknown>(
		type: string,
		data: unknown,
		options: { signal?: AbortSignal; timeoutMs?: number } = {},
	): Promise<TRes> {
		return this.rpc.request<unknown, TRes>(type, data, {
			signal: options.signal,
			timeoutMs: options.timeoutMs ?? this.requestTimeoutMs,
		});
	}

	private createSelfMessage(
		id: string,
		roomId: string,
		text: string,
		mode: SecurityMode,
		aesEngine: AesEngine,
		timestamp: number,
	): ChatMessage {
		return {
			id,
			roomId,
			from: "self",
			fromName: this.displayName,
			mode,
			...(mode === "SECURE" ? { aesEngine } : {}),
			text,
			timestamp,
			status: "sent",
		};
	}

	private handlePush(envelope: PushEnvelope<unknown>): void {
		const data = asRecord(envelope.data) ?? {};

		switch (envelope.type) {
			case "clients.list":
				this.emitEvent({
					type: "clients.list",
					clients: parseClientsListPush(envelope.data),
				});
				return;
			case "chat.message":
				void this.handleIncomingMessage(data);
				return;
			case "room.updated": {
				const room = parseRoomUpdatedPush(data);
				if (room) {
					this.emitEvent({ type: "room.updated", room });
				}
				return;
			}
			case "room.destroyed":
				this.emitEvent({
					type: "room.destroyed",
					...parseRoomDestroyedPush(data),
				});
				return;
			case "room.members":
				this.emitEvent({ type: "room.members", ...parseRoomMembersPush(data) });
				return;
			case "file.start":
			case "file.available":
				this.fileTransfers.handleFileStartPush(
					parseFilePushPayload(data),
					envelope.type === "file.available",
				);
				return;
			case "file.chunk":
				this.fileTransfers.handleFileChunkPush(data);
				return;
			case "file.complete":
			case "file.end":
				this.fileTransfers.handleFileCompletePush(data);
				return;
			default:
				return;
		}
	}

	private async handleIncomingMessage(
		data: Record<string, unknown>,
	): Promise<void> {
		const parsed = parseChatMessage(data, {
			mode: this.securityMode,
			aesEngine: this.aesEngine,
			roomId: this.activeRoomId ?? "",
		});

		let text = parsed.payload;
		let status: ChatMessage["status"] = "sent";
		let errorReason: string | undefined;

		try {
			text = await this.cryptoBridge.messages.decryptMessage({
				nonce: parsed.nonce,
				seq: parsed.seq,
				payload: parsed.payload,
				mode: parsed.mode,
				aesEngine: parsed.aesEngine,
				messageId: parsed.messageId,
				roomId: parsed.aadRoomId,
				from: parsed.from,
			});
		} catch (error) {
			status = "failed";
			text = "";
			errorReason = toErrorMessage(error);
		}

		this.emitEvent({
			type: "chat.message",
			message: {
				id: parsed.messageId,
				roomId: parsed.roomId,
				from: parsed.from,
				fromName: parsed.fromName,
				mode: parsed.mode,
				...(parsed.mode === "SECURE" ? { aesEngine: parsed.aesEngine } : {}),
				text,
				timestamp: parsed.timestamp,
				status,
				...(errorReason ? { errorReason } : {}),
			},
		});
	}

	private emitEvent(event: RelayPushEvent): void {
		for (const listener of [...this.eventListeners]) {
			try {
				listener(event);
			} catch {
				// A store listener must not break socket processing.
			}
		}
	}

	private emitWireFrame(event: WireFrameEvent): void {
		for (const listener of [...this.wireFrameListeners]) {
			try {
				listener(event);
			} catch {
				// Inspector listeners must not break socket processing.
			}
		}
	}

	private setStatus(status: SessionStatus): void {
		if (this.statusValue === status) {
			return;
		}
		this.statusValue = status;
		for (const listener of [...this.statusListeners]) {
			try {
				listener(status);
			} catch {
				// Status listeners must not break reconnect logic.
			}
		}
	}
}
