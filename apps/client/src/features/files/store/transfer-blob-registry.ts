import { useCallback, useSyncExternalStore } from "react";
import { generateImageThumbnail } from "../../../lib/image-thumbnail.ts";
import type { FileTransferItem } from "../../../types/domain.ts";

const CHAT_THUMBNAIL_MAX_DIMENSION = 768;

export interface TransferImageDimensions {
	width: number;
	height: number;
}

const transferPreviewUrls = new Map<string, string>();
const transferThumbnailUrls = new Map<string, string>();
const transferImageDimensions = new Map<string, TransferImageDimensions>();
const transferBlobUrls = new Map<string, string>();
const transferGenerations = new Map<string, number>();
const listenersByTransferId = new Map<string, Set<() => void>>();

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
	transferImageDimensions.delete(transferId);

	const objectUrl = URL.createObjectURL(file);
	if (mimeType.startsWith("image/")) {
		transferPreviewUrls.set(transferId, objectUrl);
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
		notifyTransfer(transferId);
	}
}

export function revokeTransferBlob(transferId: string): void {
	bumpTransferGeneration(transferId);
	const removedPreview = revokeUrlFromMap(transferPreviewUrls, transferId);
	const removedThumb = revokeUrlFromMap(transferThumbnailUrls, transferId);
	const removedBlob = revokeUrlFromMap(transferBlobUrls, transferId);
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
