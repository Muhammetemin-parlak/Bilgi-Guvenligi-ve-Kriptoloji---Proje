import { useSelector } from "@tanstack/react-store";
import type { RoomSummary } from "@/types/domain";
import { roomStore } from "../store/room-store";

/** Subscribes to a single room by ID without re-rendering on unrelated room edits. */
export function useRoom(roomId: string | undefined): RoomSummary | undefined {
	return useSelector(roomStore, (state) =>
		roomId ? state.rooms.find((room) => room.id === roomId) : undefined,
	);
}
