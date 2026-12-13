import { useSyncExternalStore } from "react";
import type { FileTransferItem } from "../../../types/domain.ts";

const transferPreviewUrls = new Map<string, string>();
const transferBlobUrls = new Map<string, string>();
const listeners = new Set<() => void>();

function notify(): void {
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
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

export function getTransferPreviewUrl(transferId: string): string | undefined {
	return transferPreviewUrls.get(transferId);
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
	revokeUrlFromMap(transferPreviewUrls, transferId);
	revokeUrlFromMap(transferBlobUrls, transferId);
	const objectUrl = URL.createObjectURL(file);
	if (mimeType.startsWith("image/")) {
		transferPreviewUrls.set(transferId, objectUrl);
	} else {
		transferBlobUrls.set(transferId, objectUrl);
	}
	notify();
}

export function revokeTransferBlob(transferId: string): void {
	const removedPreview = revokeUrlFromMap(transferPreviewUrls, transferId);
	const removedBlob = revokeUrlFromMap(transferBlobUrls, transferId);
	if (removedPreview || removedBlob) {
		notify();
	}
}

export function revokeTransferBlobs(transferIds: Iterable<string>): void {
	let changed = false;
	for (const transferId of transferIds) {
		const removedPreview = revokeUrlFromMap(transferPreviewUrls, transferId);
		const removedBlob = revokeUrlFromMap(transferBlobUrls, transferId);
		changed = changed || removedPreview || removedBlob;
	}
	if (changed) {
		notify();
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
	return useSyncExternalStore(
		subscribe,
		() => getTransferPreviewUrl(transferId),
		() => undefined,
	);
}

export function useHasTransferBlob(transferId: string): boolean {
	return useSyncExternalStore(
		subscribe,
		() => hasTransferBlobUrl(transferId),
		() => false,
	);
}
