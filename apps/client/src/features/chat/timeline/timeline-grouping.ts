import type { SecurityMode } from "@kripto/protocol";
import { getLocalDayKey } from "../../../lib/formatters.ts";
import type {
	ChatMessage,
	FileTransferItem,
	TimelineEntry,
} from "../../../types/domain.ts";

export type DisplayTimelineEntry =
	| {
			kind: "message";
			id: string;
			timestamp: number;
			item: ChatMessage;
	  }
	| {
			kind: "transfer";
			id: string;
			timestamp: number;
			item: FileTransferItem;
	  }
	| {
			kind: "image-batch";
			id: string;
			timestamp: number;
			from: string;
			fromName: string;
			mode: SecurityMode;
			items: FileTransferItem[];
	  };

interface PendingImageBatch {
	kind: "image-batch";
	id: string;
	timestamp: number;
	lastTimestamp: number;
	from: string;
	fromName: string;
	mode: SecurityMode;
	items: FileTransferItem[];
}

/**
 * Merges consecutive standalone collage images from the same sender within the
 * grouping window on the same local day into a single `image-batch` row so
 * incoming and historical photo bursts render as one Discord-style collage.
 */
export function groupTimelineEntries(
	entries: readonly TimelineEntry[],
	isCollageImage: (item: FileTransferItem) => boolean,
	groupWindowMs: number,
): DisplayTimelineEntry[] {
	const result: Array<
		Exclude<DisplayTimelineEntry, { kind: "image-batch" }> | PendingImageBatch
	> = [];

	for (const entry of entries) {
		if (entry.kind === "message") {
			result.push(entry);
			continue;
		}

		const transfer = entry.item;
		if (!isCollageImage(transfer)) {
			result.push(entry);
			continue;
		}

		const previous = result[result.length - 1];
		if (
			previous?.kind === "image-batch" &&
			previous.from === transfer.from &&
			getLocalDayKey(previous.timestamp) ===
				getLocalDayKey(transfer.timestamp) &&
			transfer.timestamp - previous.lastTimestamp < groupWindowMs
		) {
			previous.items.push(transfer);
			previous.lastTimestamp = transfer.timestamp;
			if (transfer.mode !== "SECURE") {
				previous.mode = transfer.mode;
			}
			continue;
		}

		result.push({
			kind: "image-batch",
			id: transfer.transferId,
			timestamp: transfer.timestamp,
			lastTimestamp: transfer.timestamp,
			from: transfer.from,
			fromName: transfer.fromName,
			mode: transfer.mode,
			items: [transfer],
		});
	}

	return result.map((item) => {
		if (item.kind !== "image-batch") {
			return item;
		}
		const { lastTimestamp: _ignored, ...clean } = item;
		return clean;
	});
}

/**
 * Returns the oldest non-system message entry for server history pagination,
 * skipping standalone file transfers and local-only system notices.
 */
export function findOldestMessageCursor(
	entries: readonly TimelineEntry[],
): { beforeTimestamp: number; beforeId: string } | undefined {
	const oldestMessage = entries.find(
		(entry) => entry.kind === "message" && !entry.item.isSystem,
	);
	if (!oldestMessage) {
		return undefined;
	}
	return {
		beforeTimestamp: oldestMessage.timestamp,
		beforeId: oldestMessage.id,
	};
}

export interface EntryGroupingFlags {
	isGrouped: boolean;
	addTopSpacing: boolean;
}

/**
 * Computes author grouping and top spacing flags shared by both message rows
 * and standalone image-batch rows in the chat timeline.
 */
export function computeEntryGrouping(params: {
	authorId: string;
	timestamp: number;
	previous: DisplayTimelineEntry | undefined;
	index: number;
	isNewDay: boolean;
	groupWindowMs: number;
}): EntryGroupingFlags {
	const { authorId, timestamp, previous, index, isNewDay, groupWindowMs } =
		params;
	const previousAuthorId =
		previous?.kind === "message" && !previous.item.isSystem
			? previous.item.from
			: previous?.kind === "image-batch"
				? previous.from
				: null;
	const isGrouped =
		!isNewDay &&
		previous !== undefined &&
		previousAuthorId === authorId &&
		timestamp - previous.timestamp < groupWindowMs;
	const precededBySystem =
		previous?.kind === "message" && Boolean(previous.item.isSystem);
	const addTopSpacing =
		!isGrouped && !isNewDay && !precededBySystem && index > 0;
	return { isGrouped, addTopSpacing };
}
