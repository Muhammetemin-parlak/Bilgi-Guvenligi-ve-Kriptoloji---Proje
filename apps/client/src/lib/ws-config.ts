import { z } from "zod";

const optionalTrimmedString = z
	.string()
	.optional()
	.transform((value) => {
		const trimmed = value?.trim();
		return trimmed && trimmed.length > 0 ? trimmed : undefined;
	});

const wsEnvSchema = z.object({
	VITE_WS_URL: optionalTrimmedString,
	VITE_WS_HOST: optionalTrimmedString,
	VITE_WS_PORT: optionalTrimmedString,
});

export interface WebSocketEnvInput {
	VITE_WS_URL?: string;
	VITE_WS_HOST?: string;
	VITE_WS_PORT?: string;
}

/**
 * Normalizes any URL or host:port string to plain ws:// (never wss://).
 * Transport encryption is intentionally omitted so Wireshark can inspect
 * application-layer INSECURE vs. SECURE payloads.
 */
function toPlainWsUrl(rawUrl: string): string {
	const stripped = rawUrl.replace(/^(?:https?|wss?|ws):\/\//i, "");
	return `ws://${stripped}`;
}

export function resolveWebSocketUrl(
	env: WebSocketEnvInput = {},
	locationHostname?: string,
): string {
	const parsed = wsEnvSchema.parse(env);

	if (parsed.VITE_WS_URL) {
		return toPlainWsUrl(parsed.VITE_WS_URL);
	}

	const normalizedLocationHost = locationHostname?.trim();
	const host =
		parsed.VITE_WS_HOST ??
		(normalizedLocationHost && normalizedLocationHost.length > 0
			? normalizedLocationHost
			: "localhost");
	const port = parsed.VITE_WS_PORT ?? "3001";

	return `ws://${host}:${port}`;
}

let cachedWebSocketUrl: { key: string; value: string } | undefined;

export function getWebSocketUrl(): string {
	const viteEnv =
		typeof import.meta !== "undefined"
			? (import.meta.env as WebSocketEnvInput | undefined)
			: undefined;
	const locationHostname =
		typeof window !== "undefined" ? window.location?.hostname : undefined;

	const env: WebSocketEnvInput = {
		VITE_WS_URL: viteEnv?.VITE_WS_URL,
		VITE_WS_HOST: viteEnv?.VITE_WS_HOST,
		VITE_WS_PORT: viteEnv?.VITE_WS_PORT,
	};
	const key = JSON.stringify([
		env.VITE_WS_URL,
		env.VITE_WS_HOST,
		env.VITE_WS_PORT,
		locationHostname,
	]);
	if (cachedWebSocketUrl?.key === key) {
		return cachedWebSocketUrl.value;
	}
	const value = resolveWebSocketUrl(env, locationHostname);
	cachedWebSocketUrl = { key, value };
	return value;
}
