import { useEffect, useState } from "react";
import { generateImageThumbnail } from "@/lib/image-thumbnail";
import { getFileId } from "./attachment-metadata";

const DEFAULT_MAX_DIMENSION = 384;
const THUMBNAIL_QUALITY = 0.82;
const REVOKE_GRACE_MS = 100;

interface CachedThumbnailEntry {
	url: string | null;
	promise: Promise<string | null> | null;
	refCount: number;
	revokeTimer: ReturnType<typeof setTimeout> | null;
}

const stagedThumbnailCache = new Map<string, CachedThumbnailEntry>();

function canUseObjectUrls(): boolean {
	return (
		typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
	);
}

function revokeObjectUrl(url: string | null): void {
	if (!url || !canUseObjectUrls()) {
		return;
	}
	URL.revokeObjectURL(url);
}

async function resolveStagedThumbnailUrl(file: File): Promise<string | null> {
	if (!canUseObjectUrls()) {
		return null;
	}
	const generated = await generateImageThumbnail(
		file,
		DEFAULT_MAX_DIMENSION,
		file.type,
		THUMBNAIL_QUALITY,
	);
	if (generated && !generated.isOriginal && generated.url) {
		return generated.url;
	}
	return URL.createObjectURL(file);
}

function retainThumbnailEntry(
	fileId: string,
	file: File,
): CachedThumbnailEntry {
	let entry = stagedThumbnailCache.get(fileId);
	if (entry) {
		if (entry.revokeTimer !== null) {
			clearTimeout(entry.revokeTimer);
			entry.revokeTimer = null;
		}
		entry.refCount += 1;
		return entry;
	}

	entry = {
		url: null,
		promise: null,
		refCount: 1,
		revokeTimer: null,
	};
	stagedThumbnailCache.set(fileId, entry);

	entry.promise = resolveStagedThumbnailUrl(file)
		.then((url) => {
			if (stagedThumbnailCache.get(fileId) !== entry) {
				revokeObjectUrl(url);
				return null;
			}
			entry.url = url;
			entry.promise = null;
			return url;
		})
		.catch(() => {
			if (stagedThumbnailCache.get(fileId) === entry) {
				entry.promise = null;
			}
			return null;
		});

	return entry;
}

function releaseThumbnailEntry(fileId: string): void {
	const entry = stagedThumbnailCache.get(fileId);
	if (!entry) {
		return;
	}
	entry.refCount = Math.max(0, entry.refCount - 1);
	if (entry.refCount > 0 || entry.revokeTimer !== null) {
		return;
	}
	entry.revokeTimer = setTimeout(() => {
		const current = stagedThumbnailCache.get(fileId);
		if (!current || current.refCount > 0) {
			return;
		}
		stagedThumbnailCache.delete(fileId);
		revokeObjectUrl(current.url);
	}, REVOKE_GRACE_MS);
}

/**
 * Creates and caches a staged attachment thumbnail keyed by stable file ID so
 * StagedAttachmentTray, ModifyAttachmentDialog, and rename/ALT edits share the
 * same downsampled object URL without redundant decoding.
 */
export function useStagedThumbnail(
	file: File | null,
	enabled = true,
): string | null {
	const fileId = file && enabled ? getFileId(file) : null;
	const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(() =>
		fileId ? (stagedThumbnailCache.get(fileId)?.url ?? null) : null,
	);

	useEffect(() => {
		if (!file || !fileId || !enabled || !canUseObjectUrls()) {
			setThumbnailUrl(null);
			return;
		}

		let cancelled = false;
		const entry = retainThumbnailEntry(fileId, file);

		if (entry.url) {
			setThumbnailUrl(entry.url);
		} else {
			setThumbnailUrl(null);
			void entry.promise?.then((url) => {
				if (!cancelled) {
					setThumbnailUrl(url);
				}
			});
		}

		return () => {
			cancelled = true;
			releaseThumbnailEntry(fileId);
		};
	}, [file, fileId, enabled]);

	return thumbnailUrl;
}
