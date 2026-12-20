import type { AesEngine, SecurityMode } from "@kripto/protocol";
import { Store } from "@tanstack/react-store";
import { setRightPanel, setSearchPanelOpen } from "@/app/workspace-ui-store";
import {
	hasTransferBlobUrl,
	revokeTransferBlob,
	revokeTransferBlobs,
	storeTransferObjectUrl,
} from "@/features/files";
import { roomStore } from "@/features/rooms";
import { sessionStore } from "@/features/session";
import { allowMissingFileSignature } from "@/lib/app-config";
import { computeFileSha256, createFallbackSha256 } from "@/lib/encoding";
import {
	AUTO_DOWNLOAD_IMAGE_MAX_BYTES,
	deriveMimeTypeFromFilename,
	isPreviewableImageFile,
} from "@/lib/file-classification";
import { getRelayAdapter, isRelayConnected } from "@/transport";
import type {
	ChatMessage,
	FileTransferItem,
	SystemMessageTone,
} from "@/types/domain";
import { getFileDescription } from "../composer/attachment-metadata";
import { resolveEffectiveSecurityMode } from "../composer/composer-encryption";
import { clearChatRoomUi } from "./chat-ui-store";

export interface HistoryCursor {
	beforeTimestamp: number;
	beforeId: string;
}

export interface ChatState {
	messagesByRoom: Record<string, ChatMessage[]>;
	transfersByRoom: Record<string, FileTransferItem[]>;
	jumpTarget: { id: string; nonce: number } | null;
	inspectedEntryId: string | null;
	inspectNonce: number;
	historyCursorByRoom: Record<string, number>;
	hasMoreHistoryByRoom: Record<string, boolean>;
	isLoadingHistoryByRoom: Record<string, boolean>;
	initialHistoryLoadedByRoom: Record<string, boolean>;
}

const CHAT_STORAGE_KEY = "kripto:chat:v1";
const CHAT_PERSIST_DEBOUNCE_MS = 300;

function loadInitialChatData(): ChatState {
	const fallback: ChatState = {
		messagesByRoom: {},
		transfersByRoom: {},
		jumpTarget: null,
		inspectedEntryId: null,
		inspectNonce: 0,
		historyCursorByRoom: {},
		hasMoreHistoryByRoom: {},
		isLoadingHistoryByRoom: {},
		initialHistoryLoadedByRoom: {},
	};
	if (typeof window === "undefined") {
		return fallback;
	}
	try {
		const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
		if (!raw) {
			return fallback;
		}
		const parsed = JSON.parse(raw) as Partial<ChatState>;
		if (!parsed.messagesByRoom || !parsed.transfersByRoom) {
			return fallback;
		}
		return {
			messagesByRoom: parsed.messagesByRoom,
			transfersByRoom: parsed.transfersByRoom,
			jumpTarget: null,
			inspectedEntryId: null,
			inspectNonce: 0,
			historyCursorByRoom: {},
			hasMoreHistoryByRoom: {},
			isLoadingHistoryByRoom: {},
			initialHistoryLoadedByRoom: {},
		};
	} catch {
		return fallback;
	}
}

export const chatStore = new Store<ChatState>(loadInitialChatData());

let suppressNextPersist = false;

if (typeof window !== "undefined") {
	let prevMessages = chatStore.state.messagesByRoom;
	let prevTransfers = chatStore.state.transfersByRoom;
	let persistTimer: ReturnType<typeof setTimeout> | null = null;

	chatStore.subscribe(() => {
		const { messagesByRoom, transfersByRoom } = chatStore.state;
		const changed =
			messagesByRoom !== prevMessages || transfersByRoom !== prevTransfers;

		if (!changed) {
			return;
		}

		prevMessages = messagesByRoom;
		prevTransfers = transfersByRoom;

		if (suppressNextPersist) {
			suppressNextPersist = false;
			return;
		}

		if (persistTimer) {
			clearTimeout(persistTimer);
		}
		persistTimer = setTimeout(() => {
			persistTimer = null;
			try {
				window.sessionStorage.setItem(
					CHAT_STORAGE_KEY,
					JSON.stringify({
						messagesByRoom: prevMessages,
						transfersByRoom: prevTransfers,
					}),
				);
			} catch {
				// Ignore storage quota or private-mode errors.
			}
		}, CHAT_PERSIST_DEBOUNCE_MS);
	});
}

function abortWsTransfer(transferId: string): void {
	const wsController = activeWsTransferControllers.get(transferId);
	if (wsController) {
		wsController.abort();
		activeWsTransferControllers.delete(transferId);
	}
}

const activeWsTransferControllers = new Map<string, AbortController>();
const pendingUploadFiles = new Map<string, File>();
const roomPurgeGeneration = new Map<string, number>();

const MAX_CONCURRENT_AUTO_DOWNLOADS = 2;

interface AutoDownloadJob {
	roomId: string;
	transferId: string;
	generation: number;
}

const autoDownloadQueue: AutoDownloadJob[] = [];
const queuedAutoDownloadIds = new Set<string>();
let activeAutoDownloadCount = 0;

export function getRoomGeneration(roomId: string): number {
	return roomPurgeGeneration.get(roomId) ?? 0;
}

export function isAutoDownloadableImage(transfer: FileTransferItem): boolean {
	return (
		isPreviewableImageFile(transfer.fileName, transfer.mimeType) &&
		transfer.direction === "download" &&
		transfer.sizeBytes > 0 &&
		transfer.sizeBytes <= AUTO_DOWNLOAD_IMAGE_MAX_BYTES
	);
}

function clearAutoDownloadQueue(roomId?: string): void {
	if (!roomId) {
		autoDownloadQueue.length = 0;
		queuedAutoDownloadIds.clear();
		return;
	}
	for (let idx = autoDownloadQueue.length - 1; idx >= 0; idx -= 1) {
		const entry = autoDownloadQueue[idx];
		if (entry && entry.roomId === roomId) {
			queuedAutoDownloadIds.delete(entry.transferId);
			autoDownloadQueue.splice(idx, 1);
		}
	}
}

function pumpAutoDownloadQueue(): void {
	while (
		activeAutoDownloadCount < MAX_CONCURRENT_AUTO_DOWNLOADS &&
		autoDownloadQueue.length > 0
	) {
		const job = autoDownloadQueue.shift();
		if (!job) {
			return;
		}
		queuedAutoDownloadIds.delete(job.transferId);

		if (
			!isRelayConnected() ||
			getRoomGeneration(job.roomId) !== job.generation ||
			!roomStore.state.joinedRoomIds.includes(job.roomId) ||
			hasTransferBlobUrl(job.transferId) ||
			activeWsTransferControllers.has(job.transferId)
		) {
			continue;
		}

		const transfer = (chatStore.state.transfersByRoom[job.roomId] ?? []).find(
			(item) => item.transferId === job.transferId,
		);
		if (transfer?.status !== "pending" || !isAutoDownloadableImage(transfer)) {
			continue;
		}

		activeAutoDownloadCount += 1;
		void runFileDownload(job.roomId, job.transferId).finally(() => {
			activeAutoDownloadCount = Math.max(0, activeAutoDownloadCount - 1);
			pumpAutoDownloadQueue();
		});
	}
}

export function enqueueAutoImageDownloads(
	roomId: string,
	transfers: ReadonlyArray<FileTransferItem>,
): void {
	if (!isRelayConnected()) {
		return;
	}
	const generation = getRoomGeneration(roomId);
	let added = false;
	for (const transfer of transfers) {
		if (
			transfer.roomId !== roomId ||
			transfer.status !== "pending" ||
			!isAutoDownloadableImage(transfer) ||
			hasTransferBlobUrl(transfer.transferId) ||
			activeWsTransferControllers.has(transfer.transferId) ||
			queuedAutoDownloadIds.has(transfer.transferId)
		) {
			continue;
		}
		queuedAutoDownloadIds.add(transfer.transferId);
		autoDownloadQueue.push({
			roomId,
			transferId: transfer.transferId,
			generation,
		});
		added = true;
	}
	if (added) {
		pumpAutoDownloadQueue();
	}
}

export function updateMessageItem(
	roomId: string,
	messageId: string,
	updater: (message: ChatMessage) => ChatMessage,
): void {
	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: (prev.messagesByRoom[roomId] ?? []).map((item) =>
				item.id === messageId ? updater(item) : item,
			),
		},
	}));
}

export function updateTransferItem(
	roomId: string,
	transferId: string,
	updater: (item: FileTransferItem) => FileTransferItem,
	options: { skipPersist?: boolean } = {},
): void {
	if (options.skipPersist) {
		suppressNextPersist = true;
	}
	chatStore.setState((prev) => ({
		...prev,
		transfersByRoom: {
			...prev.transfersByRoom,
			[roomId]: (prev.transfersByRoom[roomId] ?? []).map((item) =>
				item.transferId === transferId ? updater(item) : item,
			),
		},
	}));
}

function mergeMessagesAscending(
	incoming: ReadonlyArray<ChatMessage>,
	existing: ReadonlyArray<ChatMessage>,
): ChatMessage[] {
	const byId = new Map<string, ChatMessage>();
	for (const msg of incoming) {
		byId.set(msg.id, msg);
	}
	for (const msg of existing) {
		byId.set(msg.id, msg);
	}
	return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
}

function mergeTransfersAscending(
	incoming: ReadonlyArray<FileTransferItem>,
	existing: ReadonlyArray<FileTransferItem>,
): FileTransferItem[] {
	const incomingIds = new Set(incoming.map((item) => item.transferId));
	const byId = new Map<string, FileTransferItem>();
	for (const item of incoming) {
		byId.set(item.transferId, item);
	}
	for (const item of existing) {
		// On page refresh, sessionStorage retains completed image metadata while
		// in-memory Blob URLs are cleared; keep the pending server entry so the
		// preview image re-downloads automatically.
		const lostPreviewAfterReload =
			incomingIds.has(item.transferId) &&
			item.status === "completed" &&
			isPreviewableImageFile(item.fileName, item.mimeType) &&
			!hasTransferBlobUrl(item.transferId);
		if (lostPreviewAfterReload) {
			continue;
		}
		byId.set(item.transferId, item);
	}
	return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
}

export function resetRoomHistoryLoaded(roomId?: string): void {
	clearAutoDownloadQueue(roomId);
	chatStore.setState((prev) => {
		if (!roomId) {
			return {
				...prev,
				initialHistoryLoadedByRoom: {},
			};
		}
		if (!(roomId in prev.initialHistoryLoadedByRoom)) {
			return prev;
		}
		const nextLoaded = { ...prev.initialHistoryLoadedByRoom };
		delete nextLoaded[roomId];
		return {
			...prev,
			initialHistoryLoadedByRoom: nextLoaded,
		};
	});
}

export async function loadInitialRoomHistory(
	roomId: string,
	limit = 50,
): Promise<void> {
	const state = chatStore.state;
	if (
		!isRelayConnected() ||
		state.isLoadingHistoryByRoom[roomId] ||
		state.initialHistoryLoadedByRoom[roomId]
	) {
		return;
	}

	const generation = getRoomGeneration(roomId);
	chatStore.setState((prev) => ({
		...prev,
		isLoadingHistoryByRoom: {
			...prev.isLoadingHistoryByRoom,
			[roomId]: true,
		},
	}));

	try {
		const res = await getRelayAdapter().loadHistory(roomId, { limit });
		if (getRoomGeneration(roomId) !== generation) {
			return;
		}
		chatStore.setState((prev) => ({
			...prev,
			messagesByRoom: {
				...prev.messagesByRoom,
				[roomId]: mergeMessagesAscending(
					res.messages,
					prev.messagesByRoom[roomId] ?? [],
				),
			},
			transfersByRoom: {
				...prev.transfersByRoom,
				[roomId]: mergeTransfersAscending(
					res.transfers,
					prev.transfersByRoom[roomId] ?? [],
				),
			},
			hasMoreHistoryByRoom: {
				...prev.hasMoreHistoryByRoom,
				[roomId]: res.hasMore,
			},
			initialHistoryLoadedByRoom: {
				...prev.initialHistoryLoadedByRoom,
				[roomId]: true,
			},
			isLoadingHistoryByRoom: {
				...prev.isLoadingHistoryByRoom,
				[roomId]: false,
			},
		}));
		enqueueAutoImageDownloads(
			roomId,
			chatStore.state.transfersByRoom[roomId] ?? [],
		);
	} catch {
		if (getRoomGeneration(roomId) !== generation) {
			return;
		}
		chatStore.setState((prev) => ({
			...prev,
			isLoadingHistoryByRoom: {
				...prev.isLoadingHistoryByRoom,
				[roomId]: false,
			},
		}));
	}
}

export function hasMoreRoomHistory(roomId: string): boolean {
	const state = chatStore.state;
	return Boolean(state.hasMoreHistoryByRoom[roomId]);
}

export async function loadOlderHistory(
	roomId: string,
	options?: { limit?: number; cursor?: HistoryCursor },
): Promise<void> {
	const state = chatStore.state;
	if (
		!isRelayConnected() ||
		state.isLoadingHistoryByRoom[roomId] ||
		!hasMoreRoomHistory(roomId)
	) {
		return;
	}

	const generation = getRoomGeneration(roomId);
	const currentPage = state.historyCursorByRoom[roomId] ?? 0;
	const existing = state.messagesByRoom[roomId] ?? [];
	const oldest = existing.find((msg) => !msg.isSystem);
	const resolvedCursor =
		options?.cursor ??
		(oldest
			? { beforeTimestamp: oldest.timestamp, beforeId: oldest.id }
			: undefined);

	chatStore.setState((prev) => ({
		...prev,
		isLoadingHistoryByRoom: {
			...prev.isLoadingHistoryByRoom,
			[roomId]: true,
		},
	}));
	try {
		const res = await getRelayAdapter().loadHistory(roomId, {
			...options,
			cursor: resolvedCursor,
		});
		if (getRoomGeneration(roomId) !== generation) {
			return;
		}
		chatStore.setState((prev) => {
			const prevMessages = prev.messagesByRoom[roomId] ?? [];
			const prevTransfers = prev.transfersByRoom[roomId] ?? [];
			const nextMessages = mergeMessagesAscending(res.messages, prevMessages);
			const nextTransfers =
				res.transfers.length > 0
					? mergeTransfersAscending(res.transfers, prevTransfers)
					: prevTransfers;
			const madeProgress =
				nextMessages.length > prevMessages.length ||
				nextTransfers.length > prevTransfers.length;

			return {
				...prev,
				messagesByRoom: {
					...prev.messagesByRoom,
					[roomId]: nextMessages,
				},
				...(res.transfers.length > 0
					? {
							transfersByRoom: {
								...prev.transfersByRoom,
								[roomId]: nextTransfers,
							},
						}
					: {}),
				historyCursorByRoom: {
					...prev.historyCursorByRoom,
					[roomId]: currentPage + 1,
				},
				hasMoreHistoryByRoom: {
					...prev.hasMoreHistoryByRoom,
					[roomId]: res.hasMore && madeProgress,
				},
				isLoadingHistoryByRoom: {
					...prev.isLoadingHistoryByRoom,
					[roomId]: false,
				},
			};
		});
		enqueueAutoImageDownloads(
			roomId,
			chatStore.state.transfersByRoom[roomId] ?? [],
		);
	} catch {
		if (getRoomGeneration(roomId) !== generation) {
			return;
		}
		chatStore.setState((prev) => ({
			...prev,
			isLoadingHistoryByRoom: {
				...prev.isLoadingHistoryByRoom,
				[roomId]: false,
			},
		}));
	}
}

export function sendMessage(
	roomId: string,
	text: string,
	modeOverride?: SecurityMode,
	aesEngine?: AesEngine,
): void {
	const trimmed = text.trim();
	if (!trimmed) {
		return;
	}

	const session = sessionStore.state;
	const resolvedMode = resolveEffectiveSecurityMode(modeOverride, session.mode);
	const resolvedEngine =
		resolvedMode === "SECURE" ? (aesEngine ?? session.aesEngine) : undefined;
	const messageId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
	const connected = isRelayConnected();

	const newMessage: ChatMessage = {
		id: messageId,
		roomId,
		from: session.clientId,
		fromName: session.displayName,
		mode: resolvedMode,
		...(resolvedEngine ? { aesEngine: resolvedEngine } : {}),
		text: trimmed,
		timestamp: Date.now(),
		status: connected ? "sending" : "failed",
		...(!connected ? { errorReason: "Sunucu bağlantısı yok." } : {}),
	};

	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: [...(prev.messagesByRoom[roomId] ?? []), newMessage],
		},
	}));

	if (!connected) {
		return;
	}

	void getRelayAdapter()
		.sendMessage({
			messageId,
			roomId,
			text: trimmed,
			mode: resolvedMode,
			aesEngine: resolvedEngine ?? session.aesEngine,
		})
		.then(() => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "sent",
				errorReason: undefined,
			}));
		})
		.catch((error: unknown) => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "failed",
				errorReason:
					error instanceof Error ? error.message : "Mesaj gönderilemedi.",
			}));
		});
}

export function retryMessage(roomId: string, messageId: string): void {
	const target = (chatStore.state.messagesByRoom[roomId] ?? []).find(
		(item) => item.id === messageId,
	);
	if (!target) {
		return;
	}

	if (!isRelayConnected()) {
		updateMessageItem(roomId, messageId, (item) => ({
			...item,
			status: "failed",
			errorReason: "Sunucu bağlantısı yok.",
		}));
		return;
	}

	const session = sessionStore.state;
	const retryMode = session.mode;
	const retryEngine = retryMode === "SECURE" ? session.aesEngine : undefined;

	updateMessageItem(roomId, messageId, (item) => ({
		...item,
		mode: retryMode,
		aesEngine: retryEngine,
		status: "sending",
		errorReason: undefined,
		timestamp: Date.now(),
	}));

	void getRelayAdapter()
		.sendMessage({
			messageId,
			roomId,
			text: target.text,
			mode: retryMode,
			aesEngine: retryEngine ?? session.aesEngine,
		})
		.then(() => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "sent",
				errorReason: undefined,
			}));
		})
		.catch((error: unknown) => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "failed",
				errorReason:
					error instanceof Error ? error.message : "Mesaj gönderilemedi.",
			}));
		});
}

export function dismissFailedMessage(roomId: string, messageId: string): void {
	chatStore.setState((state) => {
		const existing = state.messagesByRoom[roomId] ?? [];
		const next = existing.filter((item) => item.id !== messageId);
		if (next.length === existing.length) {
			return state;
		}
		return {
			...state,
			messagesByRoom: {
				...state.messagesByRoom,
				[roomId]: next,
			},
		};
	});
}

export function appendSystemMessage(
	roomId: string,
	text: string,
	systemTone: SystemMessageTone = "info",
): void {
	const trimmed = text.trim();
	if (!trimmed) {
		return;
	}
	const room = roomStore.state.rooms.find((item) => item.id === roomId);
	const systemMessage: ChatMessage = {
		id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
		roomId,
		from: "system",
		fromName: "Sistem",
		mode: room?.mode ?? "SECURE",
		text: trimmed,
		timestamp: Date.now(),
		status: "sent",
		isSystem: true,
		systemTone,
	};

	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: [...(prev.messagesByRoom[roomId] ?? []), systemMessage],
		},
	}));
}

export function sendMessageWithAttachments(
	roomId: string,
	payload: {
		text: string;
		files: File[];
		modeOverride?: SecurityMode;
		aesEngine?: AesEngine;
	},
): void {
	const trimmed = payload.text.trim();
	const files = payload.files;
	if (!trimmed && files.length === 0) {
		return;
	}

	if (files.length === 0) {
		sendMessage(roomId, trimmed, payload.modeOverride, payload.aesEngine);
		return;
	}

	const generation = getRoomGeneration(roomId);
	const session = sessionStore.state;
	const resolvedMode = resolveEffectiveSecurityMode(
		payload.modeOverride,
		session.mode,
	);
	const resolvedEngine =
		resolvedMode === "SECURE"
			? (payload.aesEngine ?? session.aesEngine)
			: undefined;
	const now = Date.now();
	const messageId = `msg-${now}-${Math.random().toString(36).slice(2, 7)}`;
	const connected = isRelayConnected();

	const createdTransfers: FileTransferItem[] = files.map((file, idx) => {
		const transferId = `file-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
		const resolvedMime =
			deriveMimeTypeFromFilename(file.name, file.type) ||
			"application/octet-stream";
		const description = getFileDescription(file);
		storeTransferObjectUrl(transferId, file, resolvedMime);
		return {
			transferId,
			roomId,
			from: session.clientId,
			fromName: session.displayName,
			fileName: file.name,
			mimeType: resolvedMime,
			...(description ? { description } : {}),
			sizeBytes: file.size,
			sha256: createFallbackSha256(file),
			mode: resolvedMode,
			...(resolvedEngine ? { aesEngine: resolvedEngine } : {}),
			direction: "upload",
			status: connected ? "transferring" : "failed",
			progress: 0,
			...(!connected ? { errorReason: "Sunucu bağlantısı yok." } : {}),
			timestamp: now,
		};
	});

	const unifiedMessage: ChatMessage = {
		id: messageId,
		roomId,
		from: session.clientId,
		fromName: session.displayName,
		mode: resolvedMode,
		...(resolvedEngine ? { aesEngine: resolvedEngine } : {}),
		text: trimmed,
		attachmentIds: createdTransfers.map((item) => item.transferId),
		timestamp: now,
		status: trimmed.length > 0 ? (connected ? "sending" : "failed") : "sent",
		...(trimmed.length > 0 && !connected
			? { errorReason: "Sunucu bağlantısı yok." }
			: {}),
	};

	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: [...(prev.messagesByRoom[roomId] ?? []), unifiedMessage],
		},
		transfersByRoom: {
			...prev.transfersByRoom,
			[roomId]: [...(prev.transfersByRoom[roomId] ?? []), ...createdTransfers],
		},
	}));

	createdTransfers.forEach((transfer, idx) => {
		const file = files[idx];
		if (file) {
			pendingUploadFiles.set(transfer.transferId, file);
		}
	});

	if (connected) {
		if (trimmed.length > 0) {
			void getRelayAdapter()
				.sendMessage({
					messageId,
					roomId,
					text: trimmed,
					mode: resolvedMode,
					aesEngine: resolvedEngine ?? session.aesEngine,
				})
				.then(() => {
					updateMessageItem(roomId, messageId, (item) => ({
						...item,
						status: "sent",
						errorReason: undefined,
					}));
				})
				.catch((error: unknown) => {
					updateMessageItem(roomId, messageId, (item) => ({
						...item,
						status: "failed",
						errorReason:
							error instanceof Error ? error.message : "Mesaj gönderilemedi.",
					}));
				});
		}

		createdTransfers.forEach((transfer, idx) => {
			const file = files[idx];
			if (!file) {
				return;
			}
			pendingUploadFiles.set(transfer.transferId, file);
			runFileUpload(
				roomId,
				transfer,
				file,
				resolvedMode,
				resolvedEngine ?? session.aesEngine,
				generation,
			);
		});
		return;
	}

	createdTransfers.forEach((transfer, idx) => {
		const file = files[idx];
		if (!file) {
			return;
		}
		void computeFileSha256(file).then((sha256) => {
			if (getRoomGeneration(roomId) !== generation) {
				return;
			}
			updateTransferItem(roomId, transfer.transferId, (current) => ({
				...current,
				sha256,
			}));
		});
	});
}

async function runFileDownload(
	roomId: string,
	transferId: string,
): Promise<void> {
	if (!isRelayConnected() || activeWsTransferControllers.has(transferId)) {
		return;
	}
	const generation = getRoomGeneration(roomId);
	const controller = new AbortController();
	activeWsTransferControllers.set(transferId, controller);

	updateTransferItem(roomId, transferId, (item) => ({
		...item,
		direction: "download",
		status: "transferring",
		errorReason: undefined,
		progress: 0,
	}));

	try {
		const blob = await getRelayAdapter().downloadFile(roomId, transferId, {
			signal: controller.signal,
			onProgress: (progress) => {
				if (getRoomGeneration(roomId) !== generation) {
					return;
				}
				updateTransferItem(
					roomId,
					transferId,
					(item) => ({
						...item,
						progress,
						status: progress >= 100 ? "completed" : "transferring",
					}),
					{ skipPersist: progress < 100 },
				);
			},
		});

		activeWsTransferControllers.delete(transferId);
		if (getRoomGeneration(roomId) !== generation) {
			return;
		}
		if (!blob) {
			updateTransferItem(roomId, transferId, (item) => ({
				...item,
				status: "failed",
				errorReason: item.errorReason || "Dosya indirilemedi.",
			}));
			return;
		}
		const matched = (chatStore.state.transfersByRoom[roomId] ?? []).find(
			(item) => item.transferId === transferId,
		);
		const fileName = matched?.fileName ?? transferId;
		const mimeType = deriveMimeTypeFromFilename(
			fileName,
			matched?.mimeType || blob.type || "application/octet-stream",
		);
		if (!hasTransferBlobUrl(transferId)) {
			storeTransferObjectUrl(
				transferId,
				new File([blob], fileName, { type: mimeType }),
				mimeType,
			);
		}
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			progress: 100,
			status: "completed",
			errorReason: undefined,
		}));
	} catch (error: unknown) {
		activeWsTransferControllers.delete(transferId);
		if (controller.signal.aborted || getRoomGeneration(roomId) !== generation) {
			return;
		}
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			status: "failed",
			errorReason:
				error instanceof Error ? error.message : "Dosya indirilemedi.",
		}));
	}
}

export function startFileDownload(roomId: string, transferId: string): void {
	const target = (chatStore.state.transfersByRoom[roomId] ?? []).find(
		(item) => item.transferId === transferId,
	);
	if (target) {
		if (target.authorVerification === "invalid") {
			return;
		}
		if (
			target.authorVerification === "missing" &&
			!allowMissingFileSignature()
		) {
			return;
		}
	}
	void runFileDownload(roomId, transferId);
}

export function cancelFileTransfer(roomId: string, transferId: string): void {
	abortWsTransfer(transferId);

	const target = (chatStore.state.transfersByRoom[roomId] ?? []).find(
		(item) => item.transferId === transferId,
	);
	if (!target) {
		return;
	}

	if (target.direction === "upload") {
		pendingUploadFiles.delete(transferId);
		revokeTransferBlob(transferId);
		chatStore.setState((prev) => ({
			...prev,
			transfersByRoom: {
				...prev.transfersByRoom,
				[roomId]: (prev.transfersByRoom[roomId] ?? []).filter(
					(item) => item.transferId !== transferId,
				),
			},
			messagesByRoom: {
				...prev.messagesByRoom,
				[roomId]: (prev.messagesByRoom[roomId] ?? []).flatMap((msg) => {
					if (!msg.attachmentIds?.includes(transferId)) {
						return [msg];
					}
					const remaining = msg.attachmentIds.filter((id) => id !== transferId);
					if (remaining.length === 0 && msg.text.trim().length === 0) {
						return [];
					}
					return [
						{
							...msg,
							attachmentIds: remaining.length > 0 ? remaining : undefined,
						},
					];
				}),
			},
		}));
		return;
	}

	updateTransferItem(roomId, transferId, (item) => ({
		...item,
		status: "pending",
		progress: 0,
		errorReason: undefined,
	}));
}

export function cancelUploadBatch(roomId: string, transferIds: string[]): void {
	for (const transferId of transferIds) {
		cancelFileTransfer(roomId, transferId);
	}
}

function runFileUpload(
	roomId: string,
	transfer: Pick<FileTransferItem, "transferId" | "description">,
	file: File,
	mode: SecurityMode,
	aesEngine: AesEngine,
	generation: number,
): void {
	if (activeWsTransferControllers.has(transfer.transferId)) {
		return;
	}
	const controller = new AbortController();
	activeWsTransferControllers.set(transfer.transferId, controller);
	void getRelayAdapter()
		.sendFile(
			{
				transferId: transfer.transferId,
				roomId,
				file,
				...(transfer.description ? { description: transfer.description } : {}),
				mode,
				aesEngine,
			},
			{
				signal: controller.signal,
				onProgress: (progress) => {
					if (getRoomGeneration(roomId) !== generation) {
						return;
					}
					const isDone = progress >= 100;
					updateTransferItem(
						roomId,
						transfer.transferId,
						(current) => ({
							...current,
							progress,
							status: isDone ? "completed" : "transferring",
						}),
						{ skipPersist: !isDone },
					);
				},
			},
		)
		.then((result) => {
			activeWsTransferControllers.delete(transfer.transferId);
			pendingUploadFiles.delete(transfer.transferId);
			if (getRoomGeneration(roomId) !== generation) {
				return;
			}
			updateTransferItem(roomId, transfer.transferId, (current) => ({
				...current,
				sha256: result.sha256 || current.sha256,
				progress: 100,
				status: "completed",
				errorReason: undefined,
			}));
		})
		.catch((error: unknown) => {
			activeWsTransferControllers.delete(transfer.transferId);
			if (
				controller.signal.aborted ||
				getRoomGeneration(roomId) !== generation
			) {
				return;
			}
			updateTransferItem(roomId, transfer.transferId, (current) => ({
				...current,
				status: "failed",
				progress: 0,
				errorReason:
					error instanceof Error ? error.message : "Dosya gönderilemedi.",
			}));
		});
}

export function retryFileTransfer(roomId: string, transferId: string): void {
	const target = (chatStore.state.transfersByRoom[roomId] ?? []).find(
		(item) => item.transferId === transferId,
	);
	if (!target) {
		return;
	}
	if (target.direction === "download") {
		startFileDownload(roomId, transferId);
		return;
	}
	if (activeWsTransferControllers.has(transferId)) {
		return;
	}
	if (!isRelayConnected()) {
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			status: "failed",
			errorReason: "Sunucu bağlantısı yok.",
		}));
		return;
	}

	const file = pendingUploadFiles.get(transferId);
	if (!file) {
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			status: "failed",
			errorReason: "Dosya verisi bulunamadı; lütfen dosyayı yeniden seçin.",
		}));
		return;
	}

	const session = sessionStore.state;
	const retryMode = session.mode;
	const retryEngine = retryMode === "SECURE" ? session.aesEngine : undefined;

	updateTransferItem(roomId, transferId, (item) => ({
		...item,
		mode: retryMode,
		aesEngine: retryEngine,
		status: "transferring",
		progress: 0,
		errorReason: undefined,
		timestamp: Date.now(),
	}));

	runFileUpload(
		roomId,
		target,
		file,
		retryMode,
		retryEngine ?? session.aesEngine,
		getRoomGeneration(roomId),
	);
}

export function ingestIncomingMessage(message: ChatMessage): void {
	chatStore.setState((prev) => {
		const existing = prev.messagesByRoom[message.roomId] ?? [];
		if (existing.some((item) => item.id === message.id)) {
			return prev;
		}
		return {
			...prev,
			messagesByRoom: {
				...prev.messagesByRoom,
				[message.roomId]: [...existing, message],
			},
		};
	});
}

export function ingestIncomingTransferStart(transfer: FileTransferItem): void {
	let inserted = false;
	chatStore.setState((prev) => {
		const existing = prev.transfersByRoom[transfer.roomId] ?? [];
		if (existing.some((item) => item.transferId === transfer.transferId)) {
			return prev;
		}
		inserted = true;
		return {
			...prev,
			transfersByRoom: {
				...prev.transfersByRoom,
				[transfer.roomId]: [...existing, transfer],
			},
		};
	});

	if (
		inserted &&
		transfer.status === "pending" &&
		isAutoDownloadableImage(transfer) &&
		roomStore.state.joinedRoomIds.includes(transfer.roomId)
	) {
		enqueueAutoImageDownloads(transfer.roomId, [transfer]);
	}
}

export function completeIncomingTransfer(
	transferId: string,
	sha256?: string,
): void {
	chatStore.setState((prev) => {
		for (const [roomId, transfers] of Object.entries(prev.transfersByRoom)) {
			if (!transfers.some((item) => item.transferId === transferId)) {
				continue;
			}
			return {
				...prev,
				transfersByRoom: {
					...prev.transfersByRoom,
					[roomId]: transfers.map((item) =>
						item.transferId === transferId
							? {
									...item,
									progress: 100,
									status: "completed",
									errorReason: undefined,
									...(sha256 ? { sha256 } : {}),
								}
							: item,
					),
				},
			};
		}
		return prev;
	});
}

export function failIncomingTransfer(
	transferId: string,
	errorReason: string,
): void {
	chatStore.setState((prev) => {
		for (const [roomId, transfers] of Object.entries(prev.transfersByRoom)) {
			if (!transfers.some((item) => item.transferId === transferId)) {
				continue;
			}
			return {
				...prev,
				transfersByRoom: {
					...prev.transfersByRoom,
					[roomId]: transfers.map((item) =>
						item.transferId === transferId
							? {
									...item,
									status: "failed",
									errorReason,
								}
							: item,
					),
				},
			};
		}
		return prev;
	});
}

export function setTransferAuthorVerification(
	transferId: string,
	status: "verified" | "invalid" | "missing",
	errorReason?: string,
	senderFingerprintHex?: string,
): void {
	chatStore.setState((prev) => {
		for (const [roomId, transfers] of Object.entries(prev.transfersByRoom)) {
			if (!transfers.some((item) => item.transferId === transferId)) {
				continue;
			}
			return {
				...prev,
				transfersByRoom: {
					...prev.transfersByRoom,
					[roomId]: transfers.map((item) =>
						item.transferId === transferId
							? {
									...item,
									authorVerification: status,
									...(senderFingerprintHex ? { senderFingerprintHex } : {}),
									...(status === "invalid" && errorReason
										? { errorReason }
										: {}),
								}
							: item,
					),
				},
			};
		}
		return prev;
	});
}

export function jumpToTimelineEntry(id: string): void {
	chatStore.setState((prev) => ({
		...prev,
		jumpTarget: { id, nonce: Date.now() },
	}));
}

export function inspectTimelineEntry(entryId: string | null): void {
	chatStore.setState((prev) => ({
		...prev,
		inspectedEntryId: entryId,
		inspectNonce: prev.inspectNonce + 1,
	}));
	if (entryId !== null) {
		setSearchPanelOpen(false);
		setRightPanel("inspector");
	}
}

export function setInspectedEntryId(inspectedEntryId: string | null): void {
	chatStore.setState((prev) => ({ ...prev, inspectedEntryId }));
}

export function purgeRoomChatData(roomId: string): void {
	clearAutoDownloadQueue(roomId);
	roomPurgeGeneration.set(roomId, getRoomGeneration(roomId) + 1);

	const currentState = chatStore.state;
	const roomMessages = currentState.messagesByRoom[roomId] ?? [];
	const roomTransfers = currentState.transfersByRoom[roomId] ?? [];

	const msgIds = roomMessages.map((msg) => msg.id);
	const transferIds = roomTransfers.map((transfer) => transfer.transferId);

	for (const transferId of transferIds) {
		abortWsTransfer(transferId);
		pendingUploadFiles.delete(transferId);
	}

	revokeTransferBlobs(transferIds);
	clearChatRoomUi(roomId);

	const roomEntryIds = new Set<string>([...msgIds, ...transferIds]);

	chatStore.setState((prev) => {
		const nextMessagesByRoom = { ...prev.messagesByRoom };
		delete nextMessagesByRoom[roomId];

		const nextTransfersByRoom = { ...prev.transfersByRoom };
		delete nextTransfersByRoom[roomId];

		const nextCursorByRoom = { ...prev.historyCursorByRoom };
		delete nextCursorByRoom[roomId];

		const nextHasMoreByRoom = { ...prev.hasMoreHistoryByRoom };
		delete nextHasMoreByRoom[roomId];

		const nextLoadingByRoom = { ...prev.isLoadingHistoryByRoom };
		delete nextLoadingByRoom[roomId];

		const nextInitialLoadedByRoom = { ...prev.initialHistoryLoadedByRoom };
		delete nextInitialLoadedByRoom[roomId];

		return {
			...prev,
			messagesByRoom: nextMessagesByRoom,
			transfersByRoom: nextTransfersByRoom,
			historyCursorByRoom: nextCursorByRoom,
			hasMoreHistoryByRoom: nextHasMoreByRoom,
			isLoadingHistoryByRoom: nextLoadingByRoom,
			initialHistoryLoadedByRoom: nextInitialLoadedByRoom,
			inspectedEntryId:
				prev.inspectedEntryId && roomEntryIds.has(prev.inspectedEntryId)
					? null
					: prev.inspectedEntryId,
		};
	});
}
