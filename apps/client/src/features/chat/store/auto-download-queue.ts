import { hasTransferPreviewOrThumbnailUrl } from "@/features/files";
import { roomStore } from "@/features/rooms";
import {
	AUTO_DOWNLOAD_IMAGE_MAX_BYTES,
	isPreviewableImageFile,
} from "@/lib/file-classification";
import { isRelayConnected } from "@/transport";
import type { FileTransferItem } from "@/types/domain";
import {
	activeWsTransferControllers,
	chatStore,
	getRoomGeneration,
} from "./chat-state";

const MAX_CONCURRENT_AUTO_DOWNLOADS = 2;

interface AutoDownloadJob {
	roomId: string;
	transferId: string;
	generation: number;
}

type DownloadRunner = (roomId: string, transferId: string) => Promise<void>;

const autoDownloadQueue: AutoDownloadJob[] = [];
const queuedAutoDownloadIds = new Set<string>();
let activeAutoDownloadCount = 0;
let registeredDownloadRunner: DownloadRunner | null = null;

export function registerAutoDownloadRunner(runner: DownloadRunner): void {
	registeredDownloadRunner = runner;
}

export function isAutoDownloadableImage(transfer: FileTransferItem): boolean {
	return (
		isPreviewableImageFile(transfer.fileName, transfer.mimeType) &&
		transfer.direction === "download" &&
		transfer.sizeBytes > 0 &&
		transfer.sizeBytes <= AUTO_DOWNLOAD_IMAGE_MAX_BYTES
	);
}

export function clearAutoDownloadQueue(roomId?: string): void {
	if (!roomId) {
		autoDownloadQueue.length = 0;
		queuedAutoDownloadIds.clear();
		return;
	}
	for (let idx = autoDownloadQueue.length - 1; idx >= 0; idx -= 1) {
		const entry = autoDownloadQueue[idx];
		if (entry && entry.roomId === roomId) {
			queuedAutoDownloadIds.delete(entry.transferId);
			autoDownloadQueue.splice(idx, 1);
		}
	}
}

function pumpAutoDownloadQueue(): void {
	const runner = registeredDownloadRunner;
	if (!runner) {
		return;
	}
	while (
		activeAutoDownloadCount < MAX_CONCURRENT_AUTO_DOWNLOADS &&
		autoDownloadQueue.length > 0
	) {
		// LIFO order prioritizes newest visible images at the bottom of the timeline.
		const job = autoDownloadQueue.pop();
		if (!job) {
			return;
		}
		queuedAutoDownloadIds.delete(job.transferId);

		if (
			!isRelayConnected() ||
			getRoomGeneration(job.roomId) !== job.generation ||
			!roomStore.state.joinedRoomIds.includes(job.roomId) ||
			hasTransferPreviewOrThumbnailUrl(job.transferId) ||
			activeWsTransferControllers.has(job.transferId)
		) {
			continue;
		}

		const transfer = (chatStore.state.transfersByRoom[job.roomId] ?? []).find(
			(item) => item.transferId === job.transferId,
		);
		if (transfer?.status !== "pending" || !isAutoDownloadableImage(transfer)) {
			continue;
		}

		activeAutoDownloadCount += 1;
		void runner(job.roomId, job.transferId).finally(() => {
			activeAutoDownloadCount = Math.max(0, activeAutoDownloadCount - 1);
			pumpAutoDownloadQueue();
		});
	}
}

export function enqueueAutoImageDownloads(
	roomId: string,
	transfers: ReadonlyArray<FileTransferItem>,
): void {
	if (!isRelayConnected()) {
		return;
	}
	const generation = getRoomGeneration(roomId);
	let added = false;
	for (const transfer of transfers) {
		if (
			transfer.roomId !== roomId ||
			transfer.status !== "pending" ||
			!isAutoDownloadableImage(transfer) ||
			hasTransferPreviewOrThumbnailUrl(transfer.transferId) ||
			activeWsTransferControllers.has(transfer.transferId) ||
			queuedAutoDownloadIds.has(transfer.transferId)
		) {
			continue;
		}
		queuedAutoDownloadIds.add(transfer.transferId);
		autoDownloadQueue.push({
			roomId,
			transferId: transfer.transferId,
			generation,
		});
		added = true;
	}
	if (added) {
		pumpAutoDownloadQueue();
	}
}
