import { isSelfMember, sessionStore } from "@/features/session";
import { createSlugId } from "@/lib/formatters";
import { getRelayAdapter, isRelayConnected, syncRelay } from "@/transport";
import type {
	CreateRoomInput,
	RoomMember,
	RoomSummary,
	UpdateRoomInput,
} from "@/types/domain";
import {
	addRoom,
	DEFAULT_ROOM_TTL_MS,
	getActiveJoinCodes,
	removeRoomMembers,
	roomStore,
	setRelaySyncedRoomId,
	setRoomMembers,
	stripSelfFromOtherRooms,
	suppressRoomEviction,
	upsertRoomEntry,
	withoutRoomKey,
} from "./room-state";
import { applyRemoteRoomDestroyed } from "./room-sync";

export function createRoom(input: CreateRoomInput): RoomSummary {
	const id = createSlugId(input.name);
	const session = sessionStore.state;
	const now = Date.now();
	const trimmedDescription = input.description?.trim();
	const newRoom: RoomSummary = {
		id,
		name: input.name.trim(),
		...(trimmedDescription ? { description: trimmedDescription } : {}),
		banner: input.banner ?? (input.mode === "SECURE" ? "indigo" : "amber"),
		...(input.bannerImageUrl ? { bannerImageUrl: input.bannerImageUrl } : {}),
		visibility: input.visibility,
		mode: input.mode,
		ttlMs: input.ttlMs === undefined ? DEFAULT_ROOM_TTL_MS : input.ttlMs,
		ownerId: session.clientId,
		bannedClientIds: [],
		memberCount: 1,
		createdAt: now,
	};

	const initialMember: RoomMember = {
		clientId: session.clientId,
		name: session.displayName,
		secure: input.mode === "SECURE",
		method: input.mode === "SECURE" ? session.method : null,
		online: true,
	};

	roomStore.setState((prev) => {
		const stripped = stripSelfFromOtherRooms(prev, id, (member) =>
			isSelfMember(member, session),
		);
		return {
			...prev,
			rooms: [newRoom, ...stripped.rooms],
			membersByRoom: {
				...stripped.membersByRoom,
				[id]: [initialMember],
			},
			joinedRoomIds: [id],
			activeRoomJoinCode: null,
			relaySyncedRoomId: null,
			kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, id),
		};
	});

	syncRelay((adapter) =>
		adapter.createRoom({ ...input, id }).then((remoteRoom) => {
			addRoom(remoteRoom);
			if (roomStore.state.joinedRoomIds.includes(remoteRoom.id)) {
				setRelaySyncedRoomId(remoteRoom.id);
				if (remoteRoom.joinCode) {
					roomStore.setState((prev) => ({
						...prev,
						activeRoomJoinCode: {
							roomId: remoteRoom.id,
							joinCode: remoteRoom.joinCode as string,
						},
					}));
				}
			}
		}),
	);

	return newRoom;
}

export async function createRoomWithRelay(
	input: CreateRoomInput,
): Promise<{ ok: true; room: RoomSummary } | { ok: false; error: string }> {
	if (!isRelayConnected()) {
		return { ok: true, room: createRoom(input) };
	}

	const id = createSlugId(input.name);
	const prevSyncedRoomId = roomStore.state.relaySyncedRoomId;
	const releaseSuppression = prevSyncedRoomId
		? suppressRoomEviction(prevSyncedRoomId)
		: undefined;

	try {
		const remoteRoom = await getRelayAdapter().createRoom({ ...input, id });
		const session = sessionStore.state;
		const initialMember: RoomMember = {
			clientId: session.clientId,
			name: session.displayName,
			secure: remoteRoom.mode === "SECURE",
			method: remoteRoom.mode === "SECURE" ? session.method : null,
			online: true,
		};

		roomStore.setState((prev) => {
			const stripped = stripSelfFromOtherRooms(prev, remoteRoom.id, (member) =>
				isSelfMember(member, session),
			);
			const upserted = upsertRoomEntry(
				{
					rooms: stripped.rooms,
					roomExpiresAtByRoom: prev.roomExpiresAtByRoom,
				},
				remoteRoom,
			);
			const existingMembers = stripped.membersByRoom[remoteRoom.id];
			return {
				...prev,
				...upserted,
				membersByRoom: {
					...stripped.membersByRoom,
					[remoteRoom.id]:
						existingMembers && existingMembers.length > 0
							? existingMembers
							: [initialMember],
				},
				joinedRoomIds: [remoteRoom.id],
				activeRoomJoinCode: remoteRoom.joinCode
					? {
							roomId: remoteRoom.id,
							joinCode: remoteRoom.joinCode,
						}
					: null,
				relaySyncedRoomId: remoteRoom.id,
				kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, remoteRoom.id),
			};
		});

		return { ok: true, room: remoteRoom };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Oda oluşturulamadı.",
		};
	} finally {
		releaseSuppression?.();
	}
}

export function joinRoomById(
	roomId: string,
	joinCode?: string,
): { ok: true } | { ok: false; error: string } {
	const state = roomStore.state;
	const room = state.rooms.find((item) => item.id === roomId);
	if (!room) {
		return { ok: false, error: "Oda bulunamadı." };
	}

	const session = sessionStore.state;
	if ((room.bannedClientIds ?? []).includes(session.clientId)) {
		return { ok: false, error: "Bu odadan yasaklandınız." };
	}

	const alreadyJoined = state.joinedRoomIds.includes(roomId);
	const isOwner = room.ownerId === session.clientId;
	if (room.visibility === "private" && !alreadyJoined && !isOwner) {
		const trimmedCode = joinCode?.trim() ?? "";
		const validCodes = getActiveJoinCodes(room);
		const matchesAny =
			trimmedCode.length > 0 &&
			(room.joinCode === trimmedCode ||
				validCodes.some((grant) => grant.code === trimmedCode));
		if (!matchesAny) {
			return {
				ok: false,
				error: "Katılım kodu hatalı. Lütfen kontrol edip tekrar deneyin.",
			};
		}
	}

	const currentMembers = state.membersByRoom[roomId] ?? [];
	const hasSelf = currentMembers.some((member) =>
		isSelfMember(member, session),
	);
	const nextMembers = hasSelf
		? currentMembers
		: [
				{
					clientId: session.clientId,
					name: session.displayName,
					secure: room.mode === "SECURE",
					method: room.mode === "SECURE" ? session.method : null,
					online: true,
				},
				...currentMembers,
			];

	const trimmedJoinCode = joinCode?.trim() ?? "";
	roomStore.setState((prev) => {
		const stripped = stripSelfFromOtherRooms(prev, roomId, (member) =>
			isSelfMember(member, session),
		);
		return {
			...prev,
			joinedRoomIds: [roomId],
			activeRoomJoinCode: trimmedJoinCode
				? { roomId, joinCode: trimmedJoinCode }
				: prev.activeRoomJoinCode?.roomId === roomId
					? prev.activeRoomJoinCode
					: null,
			relaySyncedRoomId: prev.relaySyncedRoomId === roomId ? roomId : null,
			kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, roomId),
			membersByRoom: {
				...stripped.membersByRoom,
				[roomId]: nextMembers,
			},
			rooms: stripped.rooms.map((item) =>
				item.id === roomId
					? { ...item, memberCount: nextMembers.length }
					: item,
			),
		};
	});

	syncRelay((adapter) =>
		adapter.joinRoom({ roomId, joinCode }).then(() => {
			if (roomStore.state.joinedRoomIds.includes(roomId)) {
				setRelaySyncedRoomId(roomId);
			}
		}),
	);

	return { ok: true };
}

export function joinRoomByCode(
	joinCode: string,
): { ok: true; roomId: string } | { ok: false; error: string } {
	const trimmed = joinCode.trim();
	const target = roomStore.state.rooms.find(
		(room) =>
			room.visibility === "private" &&
			(room.joinCode === trimmed ||
				getActiveJoinCodes(room).some((grant) => grant.code === trimmed)),
	);
	if (!target) {
		return {
			ok: false,
			error: "Bu koda ait bir özel oda bulunamadı.",
		};
	}

	const result = joinRoomById(target.id, trimmed);
	if (!result.ok) {
		return result;
	}
	return { ok: true, roomId: target.id };
}

export async function joinRoomByIdWithRelay(
	roomId: string,
	joinCode?: string,
): Promise<{ ok: true; roomId: string } | { ok: false; error: string }> {
	if (!isRelayConnected()) {
		const local = joinRoomById(roomId, joinCode);
		return local.ok ? { ok: true, roomId } : local;
	}

	const prevSyncedRoomId = roomStore.state.relaySyncedRoomId;
	const releaseSuppression =
		prevSyncedRoomId && prevSyncedRoomId !== roomId
			? suppressRoomEviction(prevSyncedRoomId)
			: undefined;

	try {
		await getRelayAdapter().joinRoom({ roomId, joinCode });
		const session = sessionStore.state;
		const trimmedCode = joinCode?.trim() ?? "";
		roomStore.setState((prev) => {
			const stripped = stripSelfFromOtherRooms(prev, roomId, (member) =>
				isSelfMember(member, session),
			);
			return {
				...prev,
				...stripped,
				joinedRoomIds: [roomId],
				activeRoomJoinCode: trimmedCode
					? { roomId, joinCode: trimmedCode }
					: prev.activeRoomJoinCode?.roomId === roomId
						? prev.activeRoomJoinCode
						: null,
				relaySyncedRoomId: roomId,
				kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, roomId),
			};
		});
		return { ok: true, roomId };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Odaya katılınamadı.",
		};
	} finally {
		releaseSuppression?.();
	}
}

export async function joinRoomByCodeWithRelay(
	joinCode: string,
): Promise<{ ok: true; roomId: string } | { ok: false; error: string }> {
	const trimmed = joinCode.trim();
	if (!isRelayConnected()) {
		return joinRoomByCode(trimmed);
	}

	const prevSyncedRoomId = roomStore.state.relaySyncedRoomId;
	const releaseSuppression = prevSyncedRoomId
		? suppressRoomEviction(prevSyncedRoomId)
		: undefined;

	try {
		const result = await getRelayAdapter().joinRoomByCode(trimmed);
		if (result.room) {
			addRoom(result.room);
		}
		if (result.members) {
			setRoomMembers(result.roomId, result.members);
		}
		const session = sessionStore.state;
		roomStore.setState((prev) => {
			const stripped = stripSelfFromOtherRooms(prev, result.roomId, (member) =>
				isSelfMember(member, session),
			);
			return {
				...prev,
				...stripped,
				joinedRoomIds: [result.roomId],
				activeRoomJoinCode: { roomId: result.roomId, joinCode: trimmed },
				relaySyncedRoomId: result.roomId,
				kickedRoomsById: withoutRoomKey(prev.kickedRoomsById, result.roomId),
			};
		});
		return { ok: true, roomId: result.roomId };
	} catch (error) {
		return {
			ok: false,
			error:
				error instanceof Error ? error.message : "Katılım kodu doğrulanamadı.",
		};
	} finally {
		releaseSuppression?.();
	}
}

export function leaveRoom(roomId: string): void {
	const session = sessionStore.state;
	roomStore.setState((prev) => ({
		...prev,
		joinedRoomIds: prev.joinedRoomIds.filter((id) => id !== roomId),
		activeRoomJoinCode:
			prev.activeRoomJoinCode?.roomId === roomId
				? null
				: prev.activeRoomJoinCode,
		relaySyncedRoomId:
			prev.relaySyncedRoomId === roomId ? null : prev.relaySyncedRoomId,
		...removeRoomMembers(prev, roomId, (member) =>
			isSelfMember(member, session),
		),
	}));

	syncRelay((adapter) => adapter.leaveRoom(roomId));
}

export function leaveAllRooms(): void {
	const currentIds = [...roomStore.state.joinedRoomIds];
	for (const id of currentIds) {
		leaveRoom(id);
	}
}

export function kickRoomMember(roomId: string, clientId: string): void {
	roomStore.setState((prev) => ({
		...prev,
		...removeRoomMembers(
			prev,
			roomId,
			(member) => member.clientId === clientId,
		),
	}));

	syncRelay((adapter) => adapter.kickMember(roomId, clientId));
}

export function banRoomMember(roomId: string, clientId: string): void {
	roomStore.setState((prev) => ({
		...prev,
		...removeRoomMembers(
			prev,
			roomId,
			(member) => member.clientId === clientId,
			(item) => ({
				...item,
				bannedClientIds: item.bannedClientIds.includes(clientId)
					? item.bannedClientIds
					: [...item.bannedClientIds, clientId],
			}),
		),
	}));

	syncRelay((adapter) => adapter.banMember(roomId, clientId));
}

export function updateRoom(
	roomId: string,
	input: UpdateRoomInput,
): RoomSummary | null {
	let updatedRoom: RoomSummary | null = null;
	roomStore.setState((prev) => {
		const nextRooms = prev.rooms.map((room) => {
			if (room.id !== roomId) {
				return room;
			}
			const nextVisibility = input.visibility ?? room.visibility;
			const nextRoom: RoomSummary = {
				...room,
				...(input.name !== undefined
					? { name: input.name.trim() || room.name }
					: {}),
				...(input.description !== undefined
					? { description: input.description.trim() || undefined }
					: {}),
				...(input.mode !== undefined ? { mode: input.mode } : {}),
				...(input.banner !== undefined ? { banner: input.banner } : {}),
				...(input.ttlMs !== undefined ? { ttlMs: input.ttlMs } : {}),
				visibility: nextVisibility,
			};

			if (input.bannerImageUrl === null) {
				delete nextRoom.bannerImageUrl;
			} else if (input.bannerImageUrl !== undefined) {
				nextRoom.bannerImageUrl = input.bannerImageUrl || undefined;
			}

			updatedRoom = nextRoom;
			return nextRoom;
		});

		return {
			...prev,
			rooms: nextRooms,
		};
	});

	if (updatedRoom) {
		syncRelay((adapter) =>
			adapter.updateRoom(roomId, input).then((remoteRoom) => {
				addRoom(remoteRoom);
			}),
		);
	}

	return updatedRoom;
}

export function createRoomJoinCode(
	roomId: string,
	ttlMs: number | null = 15 * 60_000,
): void {
	const target = roomStore.state.rooms.find((room) => room.id === roomId);
	if (!target) {
		return;
	}

	syncRelay((adapter) =>
		adapter.createJoinCode(roomId, ttlMs).then((remoteGrant) => {
			roomStore.setState((prev) => ({
				...prev,
				rooms: prev.rooms.map((room) => {
					if (room.id !== roomId) {
						return room;
					}
					const existingCodes = getActiveJoinCodes(room);
					if (existingCodes.some((grant) => grant.id === remoteGrant.id)) {
						return room;
					}
					return {
						...room,
						joinCode: room.joinCode ?? remoteGrant.code,
						joinCodes: [...existingCodes, remoteGrant],
					};
				}),
			}));
		}),
	);
}

export function revokeRoomJoinCode(roomId: string, codeId: string): void {
	if (codeId === "initial") {
		return;
	}
	roomStore.setState((prev) => ({
		...prev,
		rooms: prev.rooms.map((room) => {
			if (room.id !== roomId) {
				return room;
			}
			const remaining = getActiveJoinCodes(room).filter(
				(grant) => grant.id !== codeId,
			);
			return {
				...room,
				joinCodes: remaining,
			};
		}),
	}));

	syncRelay((adapter) => adapter.revokeJoinCode(roomId, codeId));
}

export function destroyRoom(
	roomId: string,
	reason = "Oda kurucusu tarafından kalıcı olarak sonlandırıldı.",
): void {
	applyRemoteRoomDestroyed(roomId, reason);

	syncRelay((adapter) => adapter.destroyRoom(roomId, reason));
}
