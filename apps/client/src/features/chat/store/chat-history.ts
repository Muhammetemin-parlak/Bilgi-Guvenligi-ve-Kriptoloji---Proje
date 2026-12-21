import { hasTransferPreviewOrThumbnailUrl } from "@/features/files";
import { isPreviewableImageFile } from "@/lib/file-classification";
import {
	getRelayAdapter,
	type HistoryCursor,
	isRelayConnected,
} from "@/transport";
import type { ChatMessage, FileTransferItem } from "@/types/domain";
import {
	clearAutoDownloadQueue,
	enqueueAutoImageDownloads,
} from "./auto-download-queue";
import { chatStore, getRoomGeneration } from "./chat-state";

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
			!hasTransferPreviewOrThumbnailUrl(item.transferId);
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
	return Boolean(chatStore.state.hasMoreHistoryByRoom[roomId]);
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
