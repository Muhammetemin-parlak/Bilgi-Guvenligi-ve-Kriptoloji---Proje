import { Store } from "@tanstack/react-store";
import type {
	KickedRoomRecord,
	RoomJoinCode,
	RoomMember,
	RoomSummary,
	TerminatedRoomRecord,
} from "@/types/domain";
import { DEFAULT_TTL_MS } from "../lib/room-presets";

export interface ActiveRoomJoinCode {
	roomId: string;
	joinCode: string;
}

export interface RoomState {
	rooms: RoomSummary[];
	membersByRoom: Record<string, RoomMember[]>;
	joinedRoomIds: string[];
	activeRoomJoinCode: ActiveRoomJoinCode | null;
	relaySyncedRoomId: string | null;
	isSyncingRooms: boolean;
	hasSyncedRooms: boolean;
	terminatedRoomsById: Record<string, TerminatedRoomRecord>;
	kickedRoomsById: Record<string, KickedRoomRecord>;
	roomExpiresAtByRoom: Record<string, number | null>;
}

export const DEFAULT_ROOM_TTL_MS = DEFAULT_TTL_MS;

const ROOM_STORAGE_KEY = "kripto:rooms:v1";
const ROOM_PERSIST_DEBOUNCE_MS = 200;

interface PersistedRoomData {
	rooms: RoomSummary[];
	membersByRoom: Record<string, RoomMember[]>;
	joinedRoomIds: string[];
	activeRoomJoinCode: ActiveRoomJoinCode | null;
	terminatedRoomsById: Record<string, TerminatedRoomRecord>;
	roomExpiresAtByRoom: Record<string, number | null>;
}

function loadInitialRoomData(): PersistedRoomData {
	const fallback: PersistedRoomData = {
		rooms: [],
		membersByRoom: {},
		joinedRoomIds: [],
		activeRoomJoinCode: null,
		terminatedRoomsById: {},
		roomExpiresAtByRoom: {},
	};
	if (typeof window === "undefined") {
		return fallback;
	}
	try {
		const raw = window.sessionStorage.getItem(ROOM_STORAGE_KEY);
		if (!raw) {
			return fallback;
		}
		const parsed = JSON.parse(raw) as Partial<PersistedRoomData>;
		if (
			!Array.isArray(parsed.rooms) ||
			!parsed.membersByRoom ||
			!Array.isArray(parsed.joinedRoomIds)
		) {
			return fallback;
		}
		const singleJoined =
			parsed.joinedRoomIds.length > 0
				? [parsed.joinedRoomIds[parsed.joinedRoomIds.length - 1] as string]
				: [];
		return {
			rooms: parsed.rooms,
			membersByRoom: parsed.membersByRoom,
			joinedRoomIds: singleJoined,
			activeRoomJoinCode:
				parsed.activeRoomJoinCode &&
				typeof parsed.activeRoomJoinCode.roomId === "string" &&
				typeof parsed.activeRoomJoinCode.joinCode === "string"
					? parsed.activeRoomJoinCode
					: null,
			terminatedRoomsById: parsed.terminatedRoomsById ?? {},
			roomExpiresAtByRoom: parsed.roomExpiresAtByRoom ?? {},
		};
	} catch {
		return fallback;
	}
}

const initialData = loadInitialRoomData();

export const roomStore = new Store<RoomState>({
	rooms: initialData.rooms,
	membersByRoom: initialData.membersByRoom,
	joinedRoomIds: initialData.joinedRoomIds,
	activeRoomJoinCode: initialData.activeRoomJoinCode,
	relaySyncedRoomId: null,
	isSyncingRooms: false,
	hasSyncedRooms: false,
	terminatedRoomsById: initialData.terminatedRoomsById,
	kickedRoomsById: {},
	roomExpiresAtByRoom: initialData.roomExpiresAtByRoom,
});

const evictionSuppressedCounts = new Map<string, number>();

export function suppressRoomEviction(roomId: string): () => void {
	evictionSuppressedCounts.set(
		roomId,
		(evictionSuppressedCounts.get(roomId) ?? 0) + 1,
	);
	let released = false;
	return () => {
		if (released) {
			return;
		}
		released = true;
		const remaining = (evictionSuppressedCounts.get(roomId) ?? 1) - 1;
		if (remaining <= 0) {
			evictionSuppressedCounts.delete(roomId);
		} else {
			evictionSuppressedCounts.set(roomId, remaining);
		}
	};
}

export function isRoomEvictionSuppressed(roomId: string): boolean {
	return (evictionSuppressedCounts.get(roomId) ?? 0) > 0;
}

export function withoutRoomKey<T>(
	record: Record<string, T>,
	roomId: string,
): Record<string, T> {
	if (!(roomId in record)) {
		return record;
	}
	const next = { ...record };
	delete next[roomId];
	return next;
}

export function upsertRoomEntry(
	prev: Pick<RoomState, "rooms" | "roomExpiresAtByRoom">,
	room: RoomSummary,
): Pick<RoomState, "rooms" | "roomExpiresAtByRoom"> {
	const exists = prev.rooms.some((item) => item.id === room.id);
	const rooms = exists
		? prev.rooms.map((item) => (item.id === room.id ? room : item))
		: [...prev.rooms, room];
	const roomExpiresAtByRoom =
		room.ttlMs !== undefined
			? {
					...prev.roomExpiresAtByRoom,
					[room.id]: room.ttlMs ? Date.now() + room.ttlMs : null,
				}
			: prev.roomExpiresAtByRoom;
	return { rooms, roomExpiresAtByRoom };
}

export function removeRoomMembers(
	prev: RoomState,
	roomId: string,
	shouldRemove: (member: RoomMember) => boolean,
	updateRoomItem?: (room: RoomSummary) => RoomSummary,
): Pick<RoomState, "membersByRoom" | "rooms"> {
	const filteredMembers = (prev.membersByRoom[roomId] ?? []).filter(
		(member) => !shouldRemove(member),
	);
	return {
		membersByRoom: {
			...prev.membersByRoom,
			[roomId]: filteredMembers,
		},
		rooms: prev.rooms.map((item) => {
			if (item.id !== roomId) return item;
			const updated = { ...item, memberCount: filteredMembers.length };
			return updateRoomItem ? updateRoomItem(updated) : updated;
		}),
	};
}

export function stripSelfFromOtherRooms(
	prev: RoomState,
	keepRoomId: string,
	shouldRemove: (member: RoomMember) => boolean,
): Pick<RoomState, "membersByRoom" | "rooms"> {
	let nextMembersByRoom = prev.membersByRoom;
	let nextRooms = prev.rooms;
	for (const oldRoomId of prev.joinedRoomIds) {
		if (oldRoomId === keepRoomId) {
			continue;
		}
		const updated = removeRoomMembers(
			{ ...prev, membersByRoom: nextMembersByRoom, rooms: nextRooms },
			oldRoomId,
			shouldRemove,
		);
		nextMembersByRoom = updated.membersByRoom;
		nextRooms = updated.rooms;
	}
	return { membersByRoom: nextMembersByRoom, rooms: nextRooms };
}

if (typeof window !== "undefined") {
	let prevRooms = roomStore.state.rooms;
	let prevMembers = roomStore.state.membersByRoom;
	let prevJoined = roomStore.state.joinedRoomIds;
	let prevJoinCode = roomStore.state.activeRoomJoinCode;
	let prevTerminated = roomStore.state.terminatedRoomsById;
	let prevExpires = roomStore.state.roomExpiresAtByRoom;
	let persistTimer: ReturnType<typeof setTimeout> | null = null;

	roomStore.subscribe(() => {
		const {
			rooms,
			membersByRoom,
			joinedRoomIds,
			activeRoomJoinCode,
			terminatedRoomsById,
			roomExpiresAtByRoom,
		} = roomStore.state;
		if (
			rooms === prevRooms &&
			membersByRoom === prevMembers &&
			joinedRoomIds === prevJoined &&
			activeRoomJoinCode === prevJoinCode &&
			terminatedRoomsById === prevTerminated &&
			roomExpiresAtByRoom === prevExpires
		) {
			return;
		}
		prevRooms = rooms;
		prevMembers = membersByRoom;
		prevJoined = joinedRoomIds;
		prevJoinCode = activeRoomJoinCode;
		prevTerminated = terminatedRoomsById;
		prevExpires = roomExpiresAtByRoom;

		if (persistTimer) {
			clearTimeout(persistTimer);
		}
		persistTimer = setTimeout(() => {
			persistTimer = null;
			try {
				window.sessionStorage.setItem(
					ROOM_STORAGE_KEY,
					JSON.stringify({
						rooms: prevRooms,
						membersByRoom: prevMembers,
						joinedRoomIds: prevJoined,
						activeRoomJoinCode: prevJoinCode,
						terminatedRoomsById: prevTerminated,
						roomExpiresAtByRoom: prevExpires,
					}),
				);
			} catch {
				// Ignore storage quota or private-mode errors.
			}
		}, ROOM_PERSIST_DEBOUNCE_MS);
	});
}

export function addRoom(room: RoomSummary): void {
	roomStore.setState((prev) => ({
		...prev,
		...upsertRoomEntry(prev, room),
	}));
}

export function setRoomMembers(roomId: string, members: RoomMember[]): void {
	roomStore.setState((prev) => ({
		...prev,
		membersByRoom: {
			...prev.membersByRoom,
			[roomId]: members,
		},
	}));
}

export function ensureRoomLifetime(roomId: string): void {
	if (roomId in roomStore.state.roomExpiresAtByRoom) {
		return;
	}
	roomStore.setState((prev) => ({
		...prev,
		roomExpiresAtByRoom: {
			...prev.roomExpiresAtByRoom,
			[roomId]: Date.now() + DEFAULT_ROOM_TTL_MS,
		},
	}));
}

export function setRoomLifetime(
	roomId: string,
	durationMs: number | null,
): void {
	roomStore.setState((prev) => ({
		...prev,
		roomExpiresAtByRoom: {
			...prev.roomExpiresAtByRoom,
			[roomId]: durationMs ? Date.now() + durationMs : null,
		},
	}));
}

export function getActiveJoinCodes(
	room: RoomSummary,
	now = Date.now(),
): RoomJoinCode[] {
	if (room.visibility !== "private") {
		return [];
	}
	const explicit = (room.joinCodes ?? []).filter(
		(grant) => grant.expiresAt === null || grant.expiresAt > now,
	);
	if (explicit.length > 0) {
		return explicit;
	}
	if (room.joinCode) {
		return [
			{
				id: "initial",
				code: room.joinCode,
				createdAt: room.createdAt,
				expiresAt: null,
			},
		];
	}
	return [];
}

export function setRelaySyncedRoomId(roomId: string | null): void {
	roomStore.setState((prev) => ({
		...prev,
		relaySyncedRoomId: roomId,
	}));
}

export function clearTerminatedRoom(roomId: string): void {
	roomStore.setState((prev) => {
		if (!(roomId in prev.terminatedRoomsById)) {
			return prev;
		}
		return {
			...prev,
			terminatedRoomsById: withoutRoomKey(prev.terminatedRoomsById, roomId),
		};
	});
}

export function clearKickedRoom(roomId: string): void {
	roomStore.setState((prev) => {
		if (!(roomId in prev.kickedRoomsById)) {
			return prev;
		}
		return {
			...prev,
			kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, roomId),
		};
	});
}

export function clearAllKickedRooms(): void {
	roomStore.setState((prev) => {
		if (Object.keys(prev.kickedRoomsById).length === 0) {
			return prev;
		}
		return {
			...prev,
			kickedRoomsById: {},
		};
	});
}
