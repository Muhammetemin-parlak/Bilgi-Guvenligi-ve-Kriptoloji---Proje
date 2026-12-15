import type { AesEngine, SecurityMode } from "@kripto/protocol";

export type ComposerEncryptionOption = AesEngine | "NONE";

export function resolveRoomEncryption(
	encryption: ComposerEncryptionOption,
	roomPolicy: SecurityMode | undefined,
	defaultEngine: AesEngine,
): ComposerEncryptionOption {
	return roomPolicy === "SECURE" && encryption === "NONE"
		? defaultEngine
		: encryption;
}

export function followEnginePreference(
	current: ComposerEncryptionOption,
	nextEngine: AesEngine,
): ComposerEncryptionOption {
	return current === "NONE" ? current : nextEngine;
}

export function resolveEffectiveSecurityMode(
	roomMode: SecurityMode | undefined,
	requestedMode: SecurityMode | undefined,
	fallbackMode: SecurityMode,
): SecurityMode {
	if (roomMode === "SECURE") {
		return "SECURE";
	}
	return requestedMode ?? roomMode ?? fallbackMode;
}
