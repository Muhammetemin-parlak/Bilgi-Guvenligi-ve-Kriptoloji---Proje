import {
	appendSystemMessage,
	purgeRoomChatData,
	resetSearch,
} from "@/features/chat";
import { destroyRoom } from "@/features/rooms";
import type { SystemMessageTone } from "@/types/domain";

/**
 * Coordinates cross-feature room destruction without coupling `features/rooms`
 * directly to `features/chat`.
 */
export function destroyRoomCascade(roomId: string, reason?: string): void {
	destroyRoom(roomId, reason);
	purgeRoomChatData(roomId);
	resetSearch();
}

export function appendRoomNotice(
	roomId: string,
	text: string,
	tone: SystemMessageTone = "info",
): void {
	appendSystemMessage(roomId, text, tone);
}
