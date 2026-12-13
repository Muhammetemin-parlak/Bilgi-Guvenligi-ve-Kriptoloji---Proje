import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import {
	isSelfClientId,
	resolveClientDisplayName,
	sessionStore,
} from "@/features/session";
import type { RoomMember } from "@/types/domain";
import { roomStore } from "../store/room-store";

const EMPTY_MEMBERS: readonly RoomMember[] = [];

export interface UseRoomMembersOptions {
	/**
	 * When `true` (default), replaces the local user's member entry with the
	 * live `displayName` and `avatarUrl` from `sessionStore`.
	 */
	resolveSelf?: boolean;
}

/**
 * Subscribes to a room's member list using a stable empty sentinel and
 * optionally projects the live local profile onto the self member entry.
 */
export function useRoomMembers(
	roomId: string | undefined,
	options: UseRoomMembersOptions = {},
): readonly RoomMember[] {
	const { resolveSelf = true } = options;

	const rawMembers = useSelector(roomStore, (state) =>
		roomId ? (state.membersByRoom[roomId] ?? EMPTY_MEMBERS) : EMPTY_MEMBERS,
	);
	const currentClientId = useSelector(sessionStore, (state) => state.clientId);
	const currentDisplayName = useSelector(
		sessionStore,
		(state) => state.displayName,
	);
	const currentAvatarUrl = useSelector(
		sessionStore,
		(state) => state.avatarUrl,
	);

	return useMemo(() => {
		if (!resolveSelf || rawMembers.length === 0) {
			return rawMembers;
		}
		let changed = false;
		const resolved = rawMembers.map((member) => {
			if (!isSelfClientId(member.clientId, currentClientId)) {
				return member;
			}
			const nextName = resolveClientDisplayName(
				member.clientId,
				member.name,
				currentClientId,
				currentDisplayName,
			);
			const nextAvatarUrl = currentAvatarUrl || member.avatarUrl;
			if (nextName === member.name && nextAvatarUrl === member.avatarUrl) {
				return member;
			}
			changed = true;
			return {
				...member,
				name: nextName,
				avatarUrl: nextAvatarUrl,
			};
		});
		return changed ? resolved : rawMembers;
	}, [
		currentAvatarUrl,
		currentClientId,
		currentDisplayName,
		rawMembers,
		resolveSelf,
	]);
}
