import type { RoomMember } from "../../../types/domain.ts";
import { isSelfClientId } from "../../session/lib/identity.ts";

export interface MemberEvictionCheckInput {
	roomId: string;
	members: readonly Pick<RoomMember, "clientId">[];
	clientId: string;
	relaySyncedRoomId: string | null;
	joinedRoomIds: readonly string[];
	bannedClientIds?: readonly string[];
	isEvictionSuppressed?: boolean;
}

/**
 * Determines whether an inbound authoritative `room.members` snapshot
 * means the active user was kicked from a room they were synced into.
 * Uses strict clientId matching (never displayName) so duplicate names
 * across tabs cannot mask an eviction.
 */
export function shouldFlagMemberEviction({
	roomId,
	members,
	clientId,
	relaySyncedRoomId,
	joinedRoomIds,
	bannedClientIds,
	isEvictionSuppressed = false,
}: MemberEvictionCheckInput): boolean {
	if (isEvictionSuppressed) {
		return false;
	}
	if (relaySyncedRoomId !== roomId || !joinedRoomIds.includes(roomId)) {
		return false;
	}
	if (bannedClientIds?.includes(clientId)) {
		return false;
	}
	return !members.some((member) => isSelfClientId(member.clientId, clientId));
}
