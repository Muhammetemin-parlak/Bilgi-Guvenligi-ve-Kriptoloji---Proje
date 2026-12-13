import { classifyFile } from "../../../lib/file-classification.ts";
import { dateKeyToDate, normalizeTr } from "../../../lib/formatters.ts";
import type { TimelineEntry } from "../../../types/domain.ts";
import type { SecurityFilter } from "../store/chat-search-store.ts";

export { normalizeTr };

export type MediaContentType = "file" | "image" | "video" | "sound" | "link";
export type DateFilterKey = "before" | "during" | "after";
export type SearchFilterKey = "from" | "has" | DateFilterKey;

export interface SearchFilters {
	from: string[];
	has: MediaContentType[];
	before: string;
	during: string;
	after: string;
}

export const MEDIA_CONTENT_ORDER: readonly MediaContentType[] = [
	"image",
	"video",
	"link",
	"file",
	"sound",
];

export const DATE_FILTER_ORDER: readonly DateFilterKey[] = [
	"before",
	"during",
	"after",
];

export const MEDIA_CONTENT_LABELS: Record<MediaContentType, string> = {
	file: "dosya",
	image: "resim",
	video: "video",
	sound: "ses",
	link: "bağlantı",
};

export const FILTER_KEY_LABELS: Record<SearchFilterKey, string> = {
	from: "gönderen",
	has: "içerir",
	before: "önce",
	during: "sırasında",
	after: "sonra",
};

export const DATE_FILTER_LABELS: Record<DateFilterKey, string> = {
	before: "Önce",
	during: "Sırasında",
	after: "Sonra",
};

export const SECURITY_FILTER_LABELS: Record<SecurityFilter, string> = {
	all: "Tümü",
	secure: "Güvenli",
	insecure: "Şifresiz",
};

export function createEmptySearchFilters(): SearchFilters {
	return {
		from: [],
		has: [],
		before: "",
		during: "",
		after: "",
	};
}

export function cloneSearchFilters(filters: SearchFilters): SearchFilters {
	return {
		from: [...filters.from],
		has: [...filters.has],
		before: filters.before,
		during: filters.during,
		after: filters.after,
	};
}

export function hasActiveSearchFilters(filters: SearchFilters): boolean {
	return (
		filters.from.length > 0 ||
		filters.has.length > 0 ||
		filters.before.trim().length > 0 ||
		filters.during.trim().length > 0 ||
		filters.after.trim().length > 0
	);
}

export type SearchTimelineEntry = TimelineEntry;

const URL_REGEX = /(?:https?:\/\/|www\.)[^\s<>()]+/i;

const MEDIA_VALUE_ALIASES: Record<string, MediaContentType> = {
	file: "file",
	dosya: "file",
	image: "image",
	resim: "image",
	gorsel: "image",
	görsel: "image",
	img: "image",
	video: "video",
	sound: "sound",
	ses: "sound",
	audio: "sound",
	link: "link",
	baglanti: "link",
	bağlantı: "link",
	url: "link",
};

const KEY_ALIASES: Record<string, SearchFilterKey> = {
	from: "from",
	gonderen: "from",
	gönderen: "from",
	has: "has",
	icerir: "has",
	içerir: "has",
	before: "before",
	once: "before",
	önce: "before",
	during: "during",
	sirasinda: "during",
	sırasında: "during",
	after: "after",
	sonra: "after",
};

function normalizeMediaValue(raw: string): MediaContentType | null {
	return MEDIA_VALUE_ALIASES[normalizeTr(raw)] ?? null;
}

export function normalizeFilterKey(raw: string): SearchFilterKey | null {
	return KEY_ALIASES[normalizeTr(raw)] ?? null;
}

export function parseDateKeyToRange(
	dateKey: string,
): { start: number; end: number } | null {
	const startDate = dateKeyToDate(dateKey.trim());
	if (!startDate) return null;

	const endDate = new Date(
		startDate.getFullYear(),
		startDate.getMonth(),
		startDate.getDate(),
		23,
		59,
		59,
		999,
	);
	endDate.setFullYear(startDate.getFullYear());
	return { start: startDate.getTime(), end: endDate.getTime() };
}

export function formatDateKeyLabel(dateKey: string): string {
	const range = parseDateKeyToRange(dateKey);
	if (!range) return dateKey;
	return new Intl.DateTimeFormat("tr-TR", {
		day: "2-digit",
		month: "short",
		year: "numeric",
	}).format(range.start);
}

function entryHasMediaType(
	entry: SearchTimelineEntry,
	mediaType: MediaContentType,
): boolean {
	if (entry.kind === "message") {
		if (mediaType === "link") {
			return URL_REGEX.test(entry.item.text);
		}
		return false;
	}

	if (mediaType === "file") {
		return true;
	}
	if (mediaType === "link") {
		return URL_REGEX.test(entry.item.fileName);
	}

	const category = classifyFile(entry.item.fileName, entry.item.mimeType);
	if (mediaType === "image") return category === "image";
	if (mediaType === "video") return category === "video";
	return category === "audio";
}

const INLINE_TOKEN_PATTERN =
	/(?:^|\s)(from|gönderen|gonderen|has|içerir|icerir|before|önce|once|during|sırasında|sirasinda|after|sonra):(?:"([^"]+)"|(\S+))/giu;

export function parseInlineTokens(
	rawQuery: string,
	baseFilters: SearchFilters,
): { textQuery: string; effective: SearchFilters } {
	const effective = cloneSearchFilters(baseFilters);
	const remainingChunks: string[] = [];

	let cursor = 0;
	INLINE_TOKEN_PATTERN.lastIndex = 0;
	let match = INLINE_TOKEN_PATTERN.exec(rawQuery);

	while (match !== null) {
		const fullMatch = match[0];
		const matchStart = match.index;
		const matchEnd = matchStart + fullMatch.length;

		if (matchStart > cursor) {
			remainingChunks.push(rawQuery.slice(cursor, matchStart));
		}

		const rawKey = match[1] ?? "";
		const rawVal = (match[2] ?? match[3] ?? "").trim();
		const normalizedKey = normalizeFilterKey(rawKey);

		if (normalizedKey && rawVal) {
			if (normalizedKey === "from") {
				const lowerVal = normalizeTr(rawVal);
				const alreadyExists = effective.from.some(
					(existing) => normalizeTr(existing) === lowerVal,
				);
				if (!alreadyExists) {
					effective.from.push(rawVal);
				}
			} else if (normalizedKey === "has") {
				const media = normalizeMediaValue(rawVal);
				if (media && !effective.has.includes(media)) {
					effective.has.push(media);
				}
			} else {
				effective[normalizedKey] = rawVal;
			}
		} else {
			remainingChunks.push(fullMatch);
		}

		cursor = matchEnd;
		match = INLINE_TOKEN_PATTERN.exec(rawQuery);
	}

	if (cursor < rawQuery.length) {
		remainingChunks.push(rawQuery.slice(cursor));
	}

	const textQuery = remainingChunks.join(" ").replace(/\s+/g, " ").trim();
	return { textQuery, effective };
}

function getSearchableBodyText(entry: SearchTimelineEntry): string {
	if (entry.kind === "message") {
		return entry.item.text;
	}
	return `${entry.item.fileName} ${entry.item.mimeType}`;
}

export interface CompiledSearchQuery {
	textQuery: string;
	normalizedPhrase: string;
	terms: readonly string[];
	effective: SearchFilters;
	hasFromFilter: boolean;
	normalizedFrom: readonly string[];
	has: readonly MediaContentType[];
	hasBefore: boolean;
	beforeRange: { start: number; end: number } | null;
	hasDuring: boolean;
	duringRange: { start: number; end: number } | null;
	hasAfter: boolean;
	afterRange: { start: number; end: number } | null;
	securityFilter: SecurityFilter;
}

export function compileSearchQuery(
	rawQuery: string,
	filters: SearchFilters,
	securityFilter: SecurityFilter,
): CompiledSearchQuery {
	const { textQuery, effective } = parseInlineTokens(rawQuery, filters);
	const normalizedPhrase = textQuery.length > 0 ? normalizeTr(textQuery) : "";
	const terms =
		normalizedPhrase.length > 0
			? normalizedPhrase.split(/\s+/).filter(Boolean)
			: [];
	const normalizedFrom = effective.from
		.map(normalizeTr)
		.filter((candidate) => candidate.length > 0);

	const hasBefore = effective.before.trim().length > 0;
	const hasDuring = effective.during.trim().length > 0;
	const hasAfter = effective.after.trim().length > 0;

	return {
		textQuery,
		normalizedPhrase,
		terms,
		effective,
		hasFromFilter: effective.from.length > 0,
		normalizedFrom,
		has: effective.has,
		hasBefore,
		beforeRange: hasBefore ? parseDateKeyToRange(effective.before) : null,
		hasDuring,
		duringRange: hasDuring ? parseDateKeyToRange(effective.during) : null,
		hasAfter,
		afterRange: hasAfter ? parseDateKeyToRange(effective.after) : null,
		securityFilter,
	};
}

export function matchesCompiledSearch(
	entry: SearchTimelineEntry,
	compiled: CompiledSearchQuery,
): boolean {
	if (
		entry.kind === "message" &&
		(entry.item.isSystem || entry.item.text.trim().length === 0)
	) {
		return false;
	}
	if (compiled.securityFilter === "secure" && entry.item.mode !== "SECURE") {
		return false;
	}
	if (
		compiled.securityFilter === "insecure" &&
		entry.item.mode !== "INSECURE"
	) {
		return false;
	}

	if (compiled.hasFromFilter) {
		const sender = normalizeTr(entry.item.fromName);
		const matchesAnySender = compiled.normalizedFrom.some((needle) =>
			sender.includes(needle),
		);
		if (!matchesAnySender) {
			return false;
		}
	}

	if (compiled.has.length > 0) {
		const matchesAnyMedia = compiled.has.some((mediaType) =>
			entryHasMediaType(entry, mediaType),
		);
		if (!matchesAnyMedia) {
			return false;
		}
	}

	if (compiled.hasBefore) {
		if (
			!compiled.beforeRange ||
			entry.timestamp >= compiled.beforeRange.start
		) {
			return false;
		}
	}

	if (compiled.hasDuring) {
		if (
			!compiled.duringRange ||
			entry.timestamp < compiled.duringRange.start ||
			entry.timestamp > compiled.duringRange.end
		) {
			return false;
		}
	}

	if (compiled.hasAfter) {
		if (!compiled.afterRange || entry.timestamp <= compiled.afterRange.end) {
			return false;
		}
	}

	if (compiled.terms.length > 0) {
		const haystack = normalizeTr(
			`${entry.item.fromName} ${getSearchableBodyText(entry)}`,
		);
		for (const term of compiled.terms) {
			if (!haystack.includes(term)) {
				return false;
			}
		}
	}

	return true;
}

export function scoreCompiledRelevance(
	entry: SearchTimelineEntry,
	compiled: CompiledSearchQuery,
): number {
	const bodyText = normalizeTr(getSearchableBodyText(entry));
	const sender = normalizeTr(entry.item.fromName);

	let score = 0;

	if (compiled.normalizedPhrase.length > 0) {
		if (bodyText === compiled.normalizedPhrase) {
			score += 100;
		} else if (bodyText.includes(compiled.normalizedPhrase)) {
			score += 50;
		}

		const words = bodyText.split(/\s+/);
		for (const term of compiled.terms) {
			if (bodyText.includes(term)) {
				score += 20;
				if (words.some((word) => word.startsWith(term))) {
					score += 10;
				}
			}
			if (sender.includes(term)) {
				score += 10;
			}
		}
	}

	for (const candidate of compiled.normalizedFrom) {
		if (sender === candidate) {
			score += 8;
		}
	}

	for (const mediaType of compiled.has) {
		if (entryHasMediaType(entry, mediaType)) {
			score += 5;
		}
	}

	// Small recency tie-breaker (< 1.0) so equal relevance ranks newer entries first
	score += entry.timestamp / 1e16;
	return score;
}

export function matchesSearchFilters(
	entry: SearchTimelineEntry,
	rawQuery: string,
	filters: SearchFilters,
	securityFilter: SecurityFilter,
): boolean {
	return matchesCompiledSearch(
		entry,
		compileSearchQuery(rawQuery, filters, securityFilter),
	);
}

export function scoreSearchRelevance(
	entry: SearchTimelineEntry,
	rawQuery: string,
	filters: SearchFilters,
): number {
	return scoreCompiledRelevance(
		entry,
		compileSearchQuery(rawQuery, filters, "all"),
	);
}
