import {
	appendSystemMessage,
	purgeRoomChatData,
	resetRoomHistoryLoaded,
	resetSearch,
} from "@/features/chat";
import { destroyRoom, leaveAllRooms, leaveRoom } from "@/features/rooms";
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

/**
 * Coordinates leaving a room and resetting its loaded-history cursor without
 * creating a circular import between `features/rooms` and `features/chat`.
 */
export function leaveRoomCascade(roomId: string): void {
	leaveRoom(roomId);
	resetRoomHistoryLoaded(roomId);
}

/**
 * Leaves all joined rooms and resets all loaded-history flags (used on lobby entry).
 */
export function leaveAllRoomsCascade(): void {
	leaveAllRooms();
	resetRoomHistoryLoaded();
}

export function appendRoomNotice(
	roomId: string,
	text: string,
	tone: SystemMessageTone = "info",
): void {
	appendSystemMessage(roomId, text, tone);
}
