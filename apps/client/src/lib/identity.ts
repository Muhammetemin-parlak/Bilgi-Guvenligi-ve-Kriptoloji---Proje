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
