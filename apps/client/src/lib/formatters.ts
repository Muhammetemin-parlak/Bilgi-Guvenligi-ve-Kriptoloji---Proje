const TURKISH_CHAR_MAP: Record<string, string> = {
	ç: "c",
	Ç: "c",
	ğ: "g",
	Ğ: "g",
	ı: "i",
	I: "i",
	İ: "i",
	ö: "o",
	Ö: "o",
	ş: "s",
	Ş: "s",
	ü: "u",
	Ü: "u",
};

export function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) {
		return "0 B";
	}
	if (bytes < 1024) {
		return `${Math.round(bytes)} B`;
	}
	const units = ["KB", "MB", "GB"];
	let value = bytes / 1024;
	let unitIndex = 0;
	while (value >= 1024 && unitIndex < units.length - 1) {
		value /= 1024;
		unitIndex += 1;
	}
	return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatTime(timestamp: number): string {
	if (!Number.isFinite(timestamp)) {
		return "--:--";
	}
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) {
		return "--:--";
	}
	return new Intl.DateTimeFormat("tr-TR", {
		hour: "2-digit",
		minute: "2-digit",
	}).format(date);
}

export function getLocalDayKey(timestamp: number): string {
	if (!Number.isFinite(timestamp)) {
		return "";
	}
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function formatShortDate(timestamp: number): string {
	if (!Number.isFinite(timestamp)) {
		return "";
	}
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	const day = String(date.getDate()).padStart(2, "0");
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const year = date.getFullYear();
	return `${day}/${month}/${year}`;
}

export function formatFullDate(timestamp: number): string {
	if (!Number.isFinite(timestamp)) {
		return "";
	}
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	return new Intl.DateTimeFormat("tr-TR", {
		day: "numeric",
		month: "long",
		year: "numeric",
		weekday: "long",
	}).format(date);
}

export function formatDayDividerLabel(
	timestamp: number,
	now: number = Date.now(),
): string {
	if (!Number.isFinite(timestamp)) {
		return "";
	}
	const date = new Date(timestamp);
	const reference = new Date(now);
	if (Number.isNaN(date.getTime()) || Number.isNaN(reference.getTime())) {
		return "";
	}

	const startOfTarget = new Date(
		date.getFullYear(),
		date.getMonth(),
		date.getDate(),
	);
	const startOfToday = new Date(
		reference.getFullYear(),
		reference.getMonth(),
		reference.getDate(),
	);
	const diffDays = Math.round(
		(startOfToday.getTime() - startOfTarget.getTime()) / 86_400_000,
	);

	if (diffDays === 0) {
		return "Bugün";
	}
	if (diffDays === 1) {
		return "Dün";
	}
	if (date.getFullYear() === reference.getFullYear()) {
		return new Intl.DateTimeFormat("tr-TR", {
			day: "numeric",
			month: "long",
		}).format(date);
	}
	return new Intl.DateTimeFormat("tr-TR", {
		day: "numeric",
		month: "long",
		year: "numeric",
	}).format(date);
}

// for mocking, will be removed later
export function generateJoinCode(): string {
	const value = Math.floor(100000 + Math.random() * 900000);
	return String(value);
}

export function normalizeTr(value: string): string {
	return value.trim().toLocaleLowerCase("tr-TR");
}

export function slugifyText(value: string): string {
	const transliterated = value
		.trim()
		.replace(/[çÇğĞıIİöÖşŞüÜ]/g, (char) => TURKISH_CHAR_MAP[char] ?? char)
		.toLowerCase();
	return transliterated.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function createSlugId(name: string): string {
	const slug = slugifyText(name).slice(0, 32);
	const suffix = Math.random().toString(36).slice(2, 6);
	return slug ? `${slug}-${suffix}` : `oda-${suffix}`;
}

export function formatCountdown(remainingMs: number): string {
	if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
		return "00:00";
	}
	const totalSeconds = Math.floor(remainingMs / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const mm = String(minutes).padStart(2, "0");
	const ss = String(seconds).padStart(2, "0");
	if (hours >= 1) {
		return `${String(hours).padStart(2, "0")}:${mm}:${ss}`;
	}
	return `${mm}:${ss}`;
}

export function formatHexGroups(hex: string, groupSize = 4): string {
	const upper = hex.toUpperCase();
	const groups: string[] = [];
	for (let i = 0; i < upper.length; i += groupSize) {
		groups.push(upper.slice(i, i + groupSize));
	}
	return groups.join(" ");
}

/** Groups a lowercase/uppercase hex fingerprint into 4-character blocks. */
export function formatFingerprintGroups(hex: string, groupSize = 4): string {
	return formatHexGroups(hex, groupSize);
}

/** Unsigned 32-bit FNV-1a hash. */
// Not cryptographically secure; only for deterministic Inspector mock frames.
// Security fingerprints are SHA-256 of the raw public key, never this hash.
export function fnv1aHash(input: string): number {
	let hash = 0x811c9dc5;
	for (let index = 0; index < input.length; index += 1) {
		hash ^= input.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/** Parses a `YYYY-MM-DD` key into a local calendar date; rejects overflow. */
export function dateKeyToDate(key: string): Date | undefined {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
	if (!match) {
		return undefined;
	}
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(year, month - 1, day);
	date.setFullYear(year);
	if (
		date.getFullYear() !== year ||
		date.getMonth() !== month - 1 ||
		date.getDate() !== day
	) {
		return undefined;
	}
	return date;
}

export function dateToDateKey(date: Date): string {
	const year = String(date.getFullYear()).padStart(4, "0");
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}
