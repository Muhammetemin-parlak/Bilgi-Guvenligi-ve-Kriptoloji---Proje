import type { AesEngine, SecurityMode } from "@kripto/protocol";

export type ComposerEncryptionOption = AesEngine | "NONE";

export interface ComposerEncryptionOptionState {
	disabled: boolean;
	disabledReason?: string;
}

export interface ComposerEncryptionResolution {
	encryption: ComposerEncryptionOption;
	mode: SecurityMode;
	options: Record<ComposerEncryptionOption, ComposerEncryptionOptionState>;
}

const DISABLED_AES_REASON = "Güvenlik Merkezi şifresiz modda";
const DISABLED_NONE_REASON = "Güvenlik Merkezi şifreli modda";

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
			options: {
				LIBRARY: { disabled: true, disabledReason: DISABLED_AES_REASON },
				MANUAL: { disabled: true, disabledReason: DISABLED_AES_REASON },
				NONE: { disabled: false },
			},
		};
	}

	return {
		encryption: sessionEngine,
		mode: "SECURE",
		options: {
			LIBRARY: { disabled: false },
			MANUAL: { disabled: false },
			NONE: { disabled: true, disabledReason: DISABLED_NONE_REASON },
		},
	};
}
