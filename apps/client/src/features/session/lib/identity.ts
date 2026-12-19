import type { RoomMember, RoomSummary } from "../../../types/domain.ts";

/** Checks whether `candidateId` belongs to the active local session user. */
export function isSelfClientId(
	candidateId: string | undefined,
	sessionClientId?: string,
): boolean {
	if (!candidateId) {
		return false;
	}
	if (candidateId === "self") {
		return true;
	}
	return Boolean(sessionClientId && candidateId === sessionClientId);
}

export function resolveClientDisplayName(
	candidateId: string | undefined,
	fallbackName: string | undefined,
	sessionClientId: string,
	sessionDisplayName: string,
): string {
	if (isSelfClientId(candidateId, sessionClientId)) {
		return sessionDisplayName.trim() || fallbackName?.trim() || "Kullanıcı";
	}
	return fallbackName?.trim() || "Kullanıcı";
}

export function isSelfMember(
	member: Pick<RoomMember, "clientId" | "name">,
	session: { clientId: string; displayName?: string },
): boolean {
	if (isSelfClientId(member.clientId, session.clientId)) {
		return true;
	}
	const trimmedDisplayName = session.displayName?.trim();
	return Boolean(trimmedDisplayName && member.name === trimmedDisplayName);
}

/** Checks whether the current active session user is the room founder. */
export function isCurrentUserRoomFounder(
	room: Pick<RoomSummary, "ownerId">,
	sessionClientId: string,
): boolean {
	return room.ownerId === sessionClientId || room.ownerId === "self";
}

/** Checks whether a listed room member is the room founder. */
export function isMemberRoomFounder(
	room: Pick<RoomSummary, "ownerId">,
	memberClientId: string,
	sessionClientId: string,
): boolean {
	if (room.ownerId === memberClientId) {
		return true;
	}
	if (room.ownerId === "self") {
		return isSelfClientId(memberClientId, sessionClientId);
	}
	return false;
}

export const MAX_DISPLAY_NAME_LENGTH = 80;

/** Validates optional display name input against the relay profile length cap. */
export function validateDisplayName(value: string): string | undefined {
	if (value.trim().length > MAX_DISPLAY_NAME_LENGTH) {
		return `Kullanıcı adı en fazla ${MAX_DISPLAY_NAME_LENGTH} karakter olabilir.`;
	}
	return undefined;
}

/**
 * Compatibility helper checking room founder ownership.
 * When `localClientId` is supplied, validates `candidateClientId` against that session.
 */
export function isRoomFounder(
	room: Pick<RoomSummary, "ownerId">,
	candidateClientId: string,
	localClientId?: string,
): boolean {
	if (localClientId !== undefined) {
		return isMemberRoomFounder(room, candidateClientId, localClientId);
	}
	if (room.ownerId === candidateClientId) {
		return true;
	}
	if (room.ownerId === "self") {
		return isSelfClientId(candidateClientId);
	}
	return false;
}
