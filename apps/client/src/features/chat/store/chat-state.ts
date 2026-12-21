import { Store } from "@tanstack/react-store";
import type { ChatMessage, FileTransferItem } from "@/types/domain";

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

export const activeWsTransferControllers = new Map<string, AbortController>();
export const pendingUploadFiles = new Map<string, File>();
const roomPurgeGeneration = new Map<string, number>();

export function getRoomGeneration(roomId: string): number {
	return roomPurgeGeneration.get(roomId) ?? 0;
}

export function bumpRoomGeneration(roomId: string): number {
	const next = getRoomGeneration(roomId) + 1;
	roomPurgeGeneration.set(roomId, next);
	return next;
}

export function abortWsTransfer(transferId: string): void {
	const wsController = activeWsTransferControllers.get(transferId);
	if (wsController) {
		wsController.abort();
		activeWsTransferControllers.delete(transferId);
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

export function updateTransferById(
	transferId: string,
	updater: (item: FileTransferItem) => FileTransferItem,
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
						item.transferId === transferId ? updater(item) : item,
					),
				},
			};
		}
		return prev;
	});
}
