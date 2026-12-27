import { setRightPanel, setSearchPanelOpen } from "@/app/workspace-ui-store";
import { revokeTransferBlobs } from "@/features/files";
import { clearAutoDownloadQueue } from "./auto-download-queue";
import {
	abortWsTransfer,
	bumpRoomGeneration,
	chatStore,
	pendingUploadFiles,
} from "./chat-state";
import { clearChatRoomUi } from "./chat-ui-store";

export type { HistoryCursor } from "@/transport";
export {
	enqueueAutoImageDownloads,
	isAutoDownloadableImage,
} from "./auto-download-queue";
export {
	hasMoreRoomHistory,
	loadInitialRoomHistory,
	loadOlderHistory,
	resetRoomHistoryLoaded,
} from "./chat-history";
export {
	appendSystemMessage,
	dismissFailedMessage,
	ingestIncomingMessage,
	retryMessage,
	sendMessage,
} from "./chat-messaging";
export {
	type ChatState,
	chatStore,
	getRoomGeneration,
	updateMessageItem,
	updateTransferItem,
} from "./chat-state";
export {
	cancelFileTransfer,
	cancelUploadBatch,
	completeIncomingTransfer,
	failIncomingTransfer,
	ingestIncomingTransferStart,
	retryFileTransfer,
	sendMessageWithAttachments,
	setTransferAuthorVerification,
	startFileDownload,
} from "./chat-transfers";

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
	bumpRoomGeneration(roomId);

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
