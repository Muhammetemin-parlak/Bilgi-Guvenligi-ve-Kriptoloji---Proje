import type { RoomSummary } from "@/types/domain";

/**
 * Rooms a lobby visitor can open: public rooms plus private rooms they have
 * already joined. Results follow the search query and keep joined rooms first.
 */
export function selectLobbyRooms(
	rooms: ReadonlyArray<RoomSummary>,
	joinedRoomIds: ReadonlyArray<string>,
	query: string,
): RoomSummary[] {
	const joined = new Set(joinedRoomIds);
	const normalizedQuery = query.trim().toLocaleLowerCase("tr-TR");

	return rooms
		.filter((room) => room.visibility === "public" || joined.has(room.id))
		.filter((room) => {
			if (!normalizedQuery) return true;
			return (
				room.name.toLocaleLowerCase("tr-TR").includes(normalizedQuery) ||
				(room.description ?? "")
					.toLocaleLowerCase("tr-TR")
					.includes(normalizedQuery)
			);
		})
		.sort(
			(left, right) =>
				Number(joined.has(right.id)) - Number(joined.has(left.id)),
		);
}
