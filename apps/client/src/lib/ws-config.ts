import { z } from "zod";
import { base64ToBytes } from "./encoding.ts";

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

/** Converts a relay `ws://` / `wss://` URL to its matching `http://` / `https://` origin. */
export function getRelayHttpBaseUrl(wsUrl: string = getWebSocketUrl()): string {
	const parsed = new URL(wsUrl);
	const protocol = parsed.protocol === "wss:" ? "https:" : "http:";
	return `${protocol}//${parsed.host}`;
}

/**
 * Resolves server-hosted relative media paths (`/avatars/...`, `/banners/...`)
 * against the relay's HTTP origin so LAN clients fetch assets from the relay host.
 * Leaves `data:`, `blob:`, `http://`, and `https://` URLs unchanged.
 */
export function resolveRelayAssetUrl(
	url: string | null | undefined,
	wsUrl?: string,
): string | undefined {
	const trimmed = url?.trim();
	if (!trimmed) {
		return undefined;
	}
	if (trimmed.startsWith("/avatars/") || trimmed.startsWith("/banners/")) {
		return `${getRelayHttpBaseUrl(wsUrl)}${trimmed}`;
	}
	return trimmed;
}

const DATA_URL_RE = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i;

/**
 * Uploads a compressed `data:` image to the relay's HTTP asset endpoint
 * (`POST /avatars` or `POST /banners`) and returns its content-addressed relative URL.
 */
export async function uploadRelayMediaAsset(
	kind: "avatars" | "banners",
	dataUrl: string,
	wsUrl?: string,
): Promise<string> {
	const trimmed = dataUrl.trim();
	if (!trimmed.startsWith("data:")) {
		return trimmed;
	}
	const match = DATA_URL_RE.exec(trimmed);
	const contentType = match?.[1];
	const rawBase64 = match?.[2];
	if (!contentType || !rawBase64) {
		throw new Error("Geçersiz görsel verisi.");
	}
	const bytes = base64ToBytes(rawBase64.replace(/\s+/g, ""));
	const body = new Uint8Array(bytes.byteLength);
	body.set(bytes);

	const response = await fetch(`${getRelayHttpBaseUrl(wsUrl)}/${kind}`, {
		method: "POST",
		headers: { "Content-Type": contentType },
		body,
	});
	if (!response.ok) {
		let message = "Görsel sunucuya yüklenemedi.";
		try {
			const errBody = (await response.json()) as { error?: string };
			if (typeof errBody.error === "string" && errBody.error.length > 0) {
				message = errBody.error;
			}
		} catch {
			// Ignore JSON parse errors on error responses.
		}
		throw new Error(message);
	}
	const payload = (await response.json()) as { url?: string };
	if (typeof payload.url !== "string" || !payload.url.startsWith(`/${kind}/`)) {
		throw new Error("Sunucudan geçerli bir görsel adresi alınamadı.");
	}
	return payload.url;
}
