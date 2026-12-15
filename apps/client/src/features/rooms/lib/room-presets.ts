import type { SecurityMode } from "@kripto/protocol";
import { z } from "zod";
import type { RoomBannerPreset } from "@/types/domain";

export interface BannerOption {
	value: RoomBannerPreset;
	label: string;
	swatchClass: string;
}

export const BANNER_OPTIONS: ReadonlyArray<BannerOption> = [
	{ value: "indigo", label: "Mor", swatchClass: "bg-primary" },
	{ value: "emerald", label: "Yeşil", swatchClass: "bg-success" },
	{ value: "amber", label: "Kehribar", swatchClass: "bg-warning" },
	{ value: "rose", label: "Gül", swatchClass: "bg-destructive" },
	{ value: "sky", label: "Gök", swatchClass: "bg-sky-500" },
];

export const BANNER_GRADIENTS: Record<RoomBannerPreset, string> = {
	indigo: "from-primary/30 via-primary/10 to-surface-2",
	emerald: "from-success/25 via-primary/10 to-surface-2",
	amber: "from-warning/25 via-warning/5 to-surface-2",
	rose: "from-destructive/25 via-primary/10 to-surface-2",
	sky: "from-sky-500/25 via-primary/10 to-surface-2",
};

export const DEFAULT_TTL_MS = 1_800_000;

export const TTL_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
	{ value: "900000", label: "15 dk" },
	{ value: "1800000", label: "30 dk" },
	{ value: "3600000", label: "1 sa" },
	{ value: "none", label: "Süresiz" },
];

/** Maps a room TTL (ms, null = unlimited) to its segmented-control value. */
export function ttlToValue(ttlMs: number | null | undefined): string {
	if (ttlMs === null) {
		return "none";
	}
	return String(ttlMs ?? DEFAULT_TTL_MS);
}

/** Maps a segmented-control TTL value back to milliseconds (null = unlimited). */
export function valueToTtl(value: string): number | null {
	return value === "none" ? null : Number(value);
}

/** Banner preset used when a room has no explicit choice. */
export function getDefaultBanner(mode: SecurityMode): RoomBannerPreset {
	return mode === "SECURE" ? "indigo" : "amber";
}

export const roomNameSchema = z
	.string()
	.trim()
	.min(2, "Oda adı en az 2 karakter olmalıdır.")
	.max(40, "Oda adı en fazla 40 karakter olabilir.");

/** Builds the shareable room URL; the join code is appended when provided. */
export function buildRoomInviteUrl(roomId: string, code?: string): string {
	const origin = typeof window === "undefined" ? "" : window.location.origin;
	const query = code ? `?code=${encodeURIComponent(code)}` : "";
	return `${origin}/rooms/${roomId}${query}`;
}

export function validateRoomFormOnSubmit({
	value,
}: {
	value: { name: string };
}): { fields: { name: string | undefined } } | undefined {
	const parsed = roomNameSchema.safeParse(value.name);
	if (!parsed.success) {
		return {
			fields: {
				name: parsed.error.issues[0]?.message,
			},
		};
	}
	return undefined;
}
