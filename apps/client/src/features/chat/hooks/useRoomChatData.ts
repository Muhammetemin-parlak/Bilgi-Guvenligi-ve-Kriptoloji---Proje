import { useSelector } from "@tanstack/react-store";
import type { ChatMessage, FileTransferItem } from "@/types/domain";
import { chatStore } from "../store/chat-store";

const EMPTY_MESSAGES: readonly ChatMessage[] = [];
const EMPTY_TRANSFERS: readonly FileTransferItem[] = [];

export function useRoomMessages(
	roomId: string | undefined,
): readonly ChatMessage[] {
	return useSelector(chatStore, (state) =>
		roomId ? (state.messagesByRoom[roomId] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES,
	);
}

export function useRoomTransfers(
	roomId: string | undefined,
): readonly FileTransferItem[] {
	return useSelector(chatStore, (state) =>
		roomId
			? (state.transfersByRoom[roomId] ?? EMPTY_TRANSFERS)
			: EMPTY_TRANSFERS,
	);
}
