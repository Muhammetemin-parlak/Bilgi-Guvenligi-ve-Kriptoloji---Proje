import { z } from "zod";

/**
 * Client-side application configuration read from Vite env vars.
 *
 * Only `VITE_`-prefixed variables are exposed to the browser bundle; never
 * put server secrets here. The peer server reads the matching
 * `KRIPTO_ALLOW_MISSING_FILE_SIGNATURE` flag.
 */

const appConfigSchema = z.object({
	VITE_ALLOW_MISSING_FILE_SIGNATURE: z.string().optional(),
});

export interface AppConfig {
	/**
	 * When exactly "1", files without an author signature may be downloaded
	 * (with a visible warning). Default denies the downgrade path.
	 */
	allowMissingFileSignature: boolean;
}

let cachedConfig: AppConfig | null = null;

export function resolveAppConfig(env: {
	VITE_ALLOW_MISSING_FILE_SIGNATURE?: string;
}): AppConfig {
	const parsed = appConfigSchema.parse(env);
	return {
		allowMissingFileSignature: parsed.VITE_ALLOW_MISSING_FILE_SIGNATURE === "1",
	};
}

export function getAppConfig(): AppConfig {
	if (cachedConfig) {
		return cachedConfig;
	}
	const viteEnv =
		typeof import.meta !== "undefined"
			? (import.meta.env as
					| { VITE_ALLOW_MISSING_FILE_SIGNATURE?: string }
					| undefined)
			: undefined;
	cachedConfig = resolveAppConfig({
		VITE_ALLOW_MISSING_FILE_SIGNATURE:
			viteEnv?.VITE_ALLOW_MISSING_FILE_SIGNATURE,
	});
	return cachedConfig;
}

export function allowMissingFileSignature(): boolean {
	return getAppConfig().allowMissingFileSignature;
}
