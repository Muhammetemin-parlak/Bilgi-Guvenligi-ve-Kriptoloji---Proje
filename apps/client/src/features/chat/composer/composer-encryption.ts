import type { AesEngine, SecurityMode } from "@kripto/protocol";

export type ComposerEncryptionOption = AesEngine | "NONE";

export interface ComposerEncryptionResolution {
	encryption: ComposerEncryptionOption;
	mode: SecurityMode;
}

export function resolveEffectiveSecurityMode(
	requestedMode: SecurityMode | undefined,
	sessionMode: SecurityMode,
): SecurityMode {
	return requestedMode ?? sessionMode;
}

export function resolveComposerEncryption(
	sessionMode: SecurityMode,
	sessionEngine: AesEngine,
): ComposerEncryptionResolution {
	if (sessionMode === "INSECURE") {
		return {
			encryption: "NONE",
			mode: "INSECURE",
		};
	}

	return {
		encryption: sessionEngine,
		mode: "SECURE",
	};
}
