import { useCallback, useSyncExternalStore } from "react";
import { generateImageThumbnail } from "../../../lib/image-thumbnail.ts";
import type { FileTransferItem } from "../../../types/domain.ts";

const CHAT_THUMBNAIL_MAX_DIMENSION = 768;
export const DEFAULT_MAX_FULL_RES_BLOB_BYTES = 150 * 1024 * 1024; // 150 MiB

export interface TransferImageDimensions {
	width: number;
	height: number;
}

export interface TransferBlobCacheStats {
	totalFullResBytes: number;
	fullResCount: number;
	thumbnailCount: number;
	maxFullResBytes: number;
}

const transferPreviewUrls = new Map<string, string>();
const transferThumbnailUrls = new Map<string, string>();
const transferImageDimensions = new Map<string, TransferImageDimensions>();
const transferBlobUrls = new Map<string, string>();
/** Tracks full-resolution blob byte sizes in LRU order (oldest first). */
const fullResBlobSizes = new Map<string, number>();
const transferGenerations = new Map<string, number>();
const listenersByTransferId = new Map<string, Set<() => void>>();

let maxFullResBlobBytes = DEFAULT_MAX_FULL_RES_BLOB_BYTES;
let totalFullResBlobBytes = 0;

function notifyTransfer(transferId: string): void {
	const bucket = listenersByTransferId.get(transferId);
	if (!bucket) {
		return;
	}
	for (const listener of bucket) {
		listener();
	}
}

function subscribeTransfer(
	transferId: string,
	listener: () => void,
): () => void {
	if (!transferId) {
		return () => {};
	}
	let bucket = listenersByTransferId.get(transferId);
	if (!bucket) {
		bucket = new Set();
		listenersByTransferId.set(transferId, bucket);
	}
	bucket.add(listener);
	return () => {
		const current = listenersByTransferId.get(transferId);
		if (!current) {
			return;
		}
		current.delete(listener);
		if (current.size === 0) {
			listenersByTransferId.delete(transferId);
		}
	};
}

function bumpTransferGeneration(transferId: string): number {
	const next = (transferGenerations.get(transferId) ?? 0) + 1;
	transferGenerations.set(transferId, next);
	return next;
}

function revokeUrlFromMap(
	map: Map<string, string>,
	transferId: string,
): boolean {
	const existing = map.get(transferId);
	if (!existing) {
		return false;
	}
	if (typeof URL !== "undefined") {
		URL.revokeObjectURL(existing);
	}
	map.delete(transferId);
	return true;
}

function removeFullResSizeTracking(transferId: string): void {
	const trackedSize = fullResBlobSizes.get(transferId);
	if (trackedSize === undefined) {
		return;
	}
	fullResBlobSizes.delete(transferId);
	totalFullResBlobBytes = Math.max(0, totalFullResBlobBytes - trackedSize);
}

function evictSingleFullResBlob(transferId: string): void {
	const removedPreview = revokeUrlFromMap(transferPreviewUrls, transferId);
	const removedBlob = revokeUrlFromMap(transferBlobUrls, transferId);
	removeFullResSizeTracking(transferId);
	if (removedPreview || removedBlob) {
		notifyTransfer(transferId);
	}
}

function evictFullResBlobsIfNeeded(protectedTransferId?: string): void {
	if (totalFullResBlobBytes <= maxFullResBlobBytes) {
		return;
	}

	// Pass 1: evict oldest non-image blobs and images that already have cached thumbnails.
	for (const transferId of [...fullResBlobSizes.keys()]) {
		if (totalFullResBlobBytes <= maxFullResBlobBytes) {
			return;
		}
		if (transferId === protectedTransferId) {
			continue;
		}
		if (
			transferBlobUrls.has(transferId) ||
			transferThumbnailUrls.has(transferId)
		) {
			evictSingleFullResBlob(transferId);
		}
	}

	// Pass 2: strictly enforce the byte cap even if thumbnails are still pending or failed.
	for (const transferId of [...fullResBlobSizes.keys()]) {
		if (totalFullResBlobBytes <= maxFullResBlobBytes) {
			return;
		}
		if (transferId === protectedTransferId) {
			continue;
		}
		evictSingleFullResBlob(transferId);
	}
}

/** Updates the full-resolution LRU byte budget and immediately evicts if over limit. */
export function setMaxFullResBlobBytes(maxBytes: number): void {
	maxFullResBlobBytes = Math.max(0, maxBytes);
	evictFullResBlobsIfNeeded();
}

export function getTransferBlobCacheStats(): TransferBlobCacheStats {
	return {
		totalFullResBytes: totalFullResBlobBytes,
		fullResCount: fullResBlobSizes.size,
		thumbnailCount: transferThumbnailUrls.size,
		maxFullResBytes: maxFullResBlobBytes,
	};
}

/** Marks a cached full-resolution blob as most recently used. */
export function touchTransferBlob(transferId: string): void {
	const size = fullResBlobSizes.get(transferId);
	if (size === undefined) {
		return;
	}
	fullResBlobSizes.delete(transferId);
	fullResBlobSizes.set(transferId, size);
}

/** Full-resolution image object URL (for lightbox zoom and downloads). */
export function getTransferPreviewUrl(transferId: string): string | undefined {
	return transferPreviewUrls.get(transferId);
}

/** Downsampled WebP thumbnail URL when available, falling back to full-res. */
export function getTransferThumbnailUrl(
	transferId: string,
): string | undefined {
	return (
		transferThumbnailUrls.get(transferId) ?? transferPreviewUrls.get(transferId)
	);
}

export function getTransferImageDimensions(
	transferId: string,
): TransferImageDimensions | undefined {
	return transferImageDimensions.get(transferId);
}

export function hasTransferBlobUrl(transferId: string): boolean {
	return (
		transferPreviewUrls.has(transferId) || transferBlobUrls.has(transferId)
	);
}

/** True when either a full-resolution blob or its downsampled thumbnail is still cached. */
export function hasTransferPreviewOrThumbnailUrl(transferId: string): boolean {
	return (
		transferPreviewUrls.has(transferId) ||
		transferThumbnailUrls.has(transferId) ||
		transferBlobUrls.has(transferId)
	);
}

export function storeTransferObjectUrl(
	transferId: string,
	file: File,
	mimeType: string,
): void {
	if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
		return;
	}
	const generation = bumpTransferGeneration(transferId);
	revokeUrlFromMap(transferPreviewUrls, transferId);
	revokeUrlFromMap(transferThumbnailUrls, transferId);
	revokeUrlFromMap(transferBlobUrls, transferId);
	removeFullResSizeTracking(transferId);
	transferImageDimensions.delete(transferId);

	const byteSize = Math.max(0, file.size);
	const objectUrl = URL.createObjectURL(file);
	fullResBlobSizes.set(transferId, byteSize);
	totalFullResBlobBytes += byteSize;

	if (mimeType.startsWith("image/")) {
		transferPreviewUrls.set(transferId, objectUrl);
		evictFullResBlobsIfNeeded(transferId);
		notifyTransfer(transferId);

		void generateImageThumbnail(file, CHAT_THUMBNAIL_MAX_DIMENSION, mimeType)
			.then((result) => {
				if (!result) {
					return;
				}
				if (transferGenerations.get(transferId) !== generation) {
					if (!result.isOriginal && result.url) {
						URL.revokeObjectURL(result.url);
					}
					return;
				}
				transferImageDimensions.set(transferId, {
					width: result.width,
					height: result.height,
				});
				if (!result.isOriginal && result.url) {
					transferThumbnailUrls.set(transferId, result.url);
				}
				notifyTransfer(transferId);
			})
			.catch(() => {
				// Keep using full-resolution preview URL on thumbnail failure.
			});
	} else {
		transferBlobUrls.set(transferId, objectUrl);
		evictFullResBlobsIfNeeded(transferId);
		notifyTransfer(transferId);
	}
}

export function revokeTransferBlob(transferId: string): void {
	bumpTransferGeneration(transferId);
	const removedPreview = revokeUrlFromMap(transferPreviewUrls, transferId);
	const removedThumb = revokeUrlFromMap(transferThumbnailUrls, transferId);
	const removedBlob = revokeUrlFromMap(transferBlobUrls, transferId);
	removeFullResSizeTracking(transferId);
	const removedDims = transferImageDimensions.delete(transferId);
	if (removedPreview || removedThumb || removedBlob || removedDims) {
		notifyTransfer(transferId);
	}
}

export function revokeTransferBlobs(transferIds: Iterable<string>): void {
	for (const transferId of transferIds) {
		revokeTransferBlob(transferId);
	}
}

export function triggerTransferFileDownload(item: FileTransferItem): boolean {
	if (typeof document === "undefined") {
		return false;
	}
	const url =
		transferPreviewUrls.get(item.transferId) ??
		transferBlobUrls.get(item.transferId);
	if (!url) {
		return false;
	}
	touchTransferBlob(item.transferId);
	const link = document.createElement("a");
	link.href = url;
	link.download = item.fileName;
	document.body.appendChild(link);
	link.click();
	link.remove();
	return true;
}

export function useTransferPreviewUrl(transferId: string): string | undefined {
	const subscribe = useCallback(
		(listener: () => void) => subscribeTransfer(transferId, listener),
		[transferId],
	);
	return useSyncExternalStore(
		subscribe,
		() => getTransferPreviewUrl(transferId),
		() => undefined,
	);
}

export function useTransferThumbnailUrl(
	transferId: string,
): string | undefined {
	const subscribe = useCallback(
		(listener: () => void) => subscribeTransfer(transferId, listener),
		[transferId],
	);
	return useSyncExternalStore(
		subscribe,
		() => getTransferThumbnailUrl(transferId),
		() => undefined,
	);
}

export function useTransferImageDimensions(
	transferId: string,
): TransferImageDimensions | undefined {
	const subscribe = useCallback(
		(listener: () => void) => subscribeTransfer(transferId, listener),
		[transferId],
	);
	return useSyncExternalStore(
		subscribe,
		() => getTransferImageDimensions(transferId),
		() => undefined,
	);
}

export function useHasTransferBlob(transferId: string): boolean {
	const subscribe = useCallback(
		(listener: () => void) => subscribeTransfer(transferId, listener),
		[transferId],
	);
	return useSyncExternalStore(
		subscribe,
		() => hasTransferBlobUrl(transferId),
		() => false,
	);
}
