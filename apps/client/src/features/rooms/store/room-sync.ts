import { sessionStore } from "@/features/session";
import { getRelayAdapter, isRelayConnected } from "@/transport";
import type {
	RoomMember,
	RoomSummary,
	TerminatedRoomRecord,
} from "@/types/domain";
import { shouldFlagMemberEviction } from "../lib/room-eviction";
import {
	isRoomEvictionSuppressed,
	roomStore,
	upsertRoomEntry,
	withoutRoomKey,
} from "./room-state";

export function applyRemoteRoomUpdated(room: RoomSummary): boolean {
	const clientId = sessionStore.state.clientId;
	const isBannedSelf = room.bannedClientIds.includes(clientId);
	let wasJoinedAndNowBanned = false;

	roomStore.setState((prev) => {
		const isJoinedOrOwner =
			room.ownerId === clientId || prev.joinedRoomIds.includes(room.id);
		if (room.visibility === "private" && !isJoinedOrOwner && !isBannedSelf) {
			if (!prev.rooms.some((item) => item.id === room.id)) {
				return prev;
			}
			return {
				...prev,
				rooms: prev.rooms.filter((item) => item.id !== room.id),
				roomExpiresAtByRoom: withoutRoomKey(prev.roomExpiresAtByRoom, room.id),
			};
		}

		const upserted = upsertRoomEntry(prev, room);
		if (!isBannedSelf) {
			return {
				...prev,
				...upserted,
			};
		}

		wasJoinedAndNowBanned = prev.joinedRoomIds.includes(room.id);
		return {
			...prev,
			...upserted,
			joinedRoomIds: prev.joinedRoomIds.filter((id) => id !== room.id),
			activeRoomJoinCode:
				prev.activeRoomJoinCode?.roomId === room.id
					? null
					: prev.activeRoomJoinCode,
			relaySyncedRoomId:
				prev.relaySyncedRoomId === room.id ? null : prev.relaySyncedRoomId,
			kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, room.id),
		};
	});

	return wasJoinedAndNowBanned;
}

export function applyRemoteRoomDestroyed(
	roomId: string,
	reason = "Oda kurucusu tarafından kalıcı olarak sonlandırıldı.",
): void {
	roomStore.setState((prev) => {
		const target = prev.rooms.find((room) => room.id === roomId);
		const nextMembers = { ...prev.membersByRoom };
		delete nextMembers[roomId];
		const nextExpires = { ...prev.roomExpiresAtByRoom };
		delete nextExpires[roomId];
		const record: TerminatedRoomRecord = {
			roomId,
			roomName: target?.name ?? roomId,
			reason,
			terminatedAt: Date.now(),
		};
		return {
			...prev,
			rooms: prev.rooms.filter((room) => room.id !== roomId),
			membersByRoom: nextMembers,
			joinedRoomIds: prev.joinedRoomIds.filter((id) => id !== roomId),
			activeRoomJoinCode:
				prev.activeRoomJoinCode?.roomId === roomId
					? null
					: prev.activeRoomJoinCode,
			relaySyncedRoomId:
				prev.relaySyncedRoomId === roomId ? null : prev.relaySyncedRoomId,
			roomExpiresAtByRoom: nextExpires,
			kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, roomId),
			terminatedRoomsById: {
				...prev.terminatedRoomsById,
				[roomId]: record,
			},
		};
	});
}

export function applyRemoteRoomMembers(
	roomId: string,
	members: RoomMember[],
): boolean {
	const clientId = sessionStore.state.clientId;
	let wasEvicted = false;

	roomStore.setState((prev) => {
		const room = prev.rooms.find((item) => item.id === roomId);
		wasEvicted = shouldFlagMemberEviction({
			roomId,
			members,
			clientId,
			relaySyncedRoomId: prev.relaySyncedRoomId,
			joinedRoomIds: prev.joinedRoomIds,
			bannedClientIds: room?.bannedClientIds,
			isEvictionSuppressed: isRoomEvictionSuppressed(roomId),
		});

		const nextMembersByRoom = {
			...prev.membersByRoom,
			[roomId]: members,
		};

		if (!wasEvicted) {
			return {
				...prev,
				membersByRoom: nextMembersByRoom,
			};
		}

		return {
			...prev,
			membersByRoom: nextMembersByRoom,
			joinedRoomIds: prev.joinedRoomIds.filter((id) => id !== roomId),
			activeRoomJoinCode:
				prev.activeRoomJoinCode?.roomId === roomId
					? null
					: prev.activeRoomJoinCode,
			relaySyncedRoomId:
				prev.relaySyncedRoomId === roomId ? null : prev.relaySyncedRoomId,
			kickedRoomsById: {
				...prev.kickedRoomsById,
				[roomId]: {
					roomId,
					roomName: room?.name ?? roomId,
					kickedAt: Date.now(),
				},
			},
		};
	});

	return wasEvicted;
}

export async function syncRoomsFromRelay(options?: {
	preserveRoomIds?: string[];
}): Promise<void> {
	if (!isRelayConnected()) {
		return;
	}
	roomStore.setState((prev) => ({
		...prev,
		isSyncingRooms: true,
	}));
	try {
		const remoteRooms = await getRelayAdapter().listRooms();
		const remoteIds = new Set(remoteRooms.map((room) => room.id));
		const preserveIds = new Set(options?.preserveRoomIds ?? []);
		roomStore.setState((prev) => ({
			...prev,
			rooms: remoteRooms,
			joinedRoomIds: prev.joinedRoomIds.filter(
				(id) => remoteIds.has(id) || preserveIds.has(id),
			),
			isSyncingRooms: false,
			hasSyncedRooms: true,
		}));
	} catch {
		roomStore.setState((prev) => ({
			...prev,
			isSyncingRooms: false,
		}));
	}
}
