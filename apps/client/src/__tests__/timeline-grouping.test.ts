import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	findOldestMessageCursor,
	groupTimelineEntries,
} from "../features/chat/timeline/timeline-grouping.ts";
import { isPreviewableImageFile } from "../lib/file-classification.ts";
import type { FileTransferItem, TimelineEntry } from "../types/domain.ts";

function makeTransfer(
	overrides: Partial<FileTransferItem> & { transferId: string },
): FileTransferItem {
	return {
		roomId: "room-1",
		from: "alice",
		fromName: "Alice",
		fileName: `${overrides.transferId}.jpg`,
		mimeType: "image/jpeg",
		sizeBytes: 256_000,
		sha256: "a".repeat(64),
		mode: "SECURE",
		direction: "download",
		status: "completed",
		progress: 100,
		timestamp: 1_700_000_000_000,
		...overrides,
	};
}

const isCollageCandidate = (item: FileTransferItem) =>
	isPreviewableImageFile(item.fileName, item.mimeType) &&
	(item.status === "completed" || item.status === "pending");

describe("timeline image-batch grouping", () => {
	const GROUP_WINDOW_MS = 5 * 60 * 1000;

	it("groups 10 consecutive standalone images from the same sender into one image-batch preserving order", () => {
		const baseTs = 1_700_000_000_000;
		const entries: TimelineEntry[] = Array.from({ length: 10 }, (_, idx) => {
			const item = makeTransfer({
				transferId: `img-${idx + 1}`,
				timestamp: baseTs + idx * 500,
			});
			return {
				kind: "transfer",
				id: item.transferId,
				timestamp: item.timestamp,
				item,
			};
		});

		const grouped = groupTimelineEntries(
			entries,
			isCollageCandidate,
			GROUP_WINDOW_MS,
		);
		assert.equal(grouped.length, 1);
		assert.equal(grouped[0]?.kind, "image-batch");
		if (grouped[0]?.kind === "image-batch") {
			assert.equal(grouped[0].items.length, 10);
			assert.deepEqual(
				grouped[0].items.map((item) => item.transferId),
				entries.map((entry) => entry.id),
			);
		}
	});

	it("splits batches across different senders, time gaps, non-image files, and messages", () => {
		const baseTs = 1_700_000_000_000;
		const img1 = makeTransfer({
			transferId: "img-a1",
			from: "alice",
			fromName: "Alice",
			timestamp: baseTs,
		});
		const img2 = makeTransfer({
			transferId: "img-a2",
			from: "alice",
			fromName: "Alice",
			timestamp: baseTs + 1_000,
		});
		const imgBob = makeTransfer({
			transferId: "img-b1",
			from: "bob",
			fromName: "Bob",
			timestamp: baseTs + 2_000,
		});
		const pdf = makeTransfer({
			transferId: "doc-1",
			from: "bob",
			fromName: "Bob",
			fileName: "report.pdf",
			mimeType: "application/pdf",
			timestamp: baseTs + 3_000,
		});
		const imgBobLater = makeTransfer({
			transferId: "img-b2",
			from: "bob",
			fromName: "Bob",
			timestamp: baseTs + 4_000,
		});
		const imgBobFarLater = makeTransfer({
			transferId: "img-b3",
			from: "bob",
			fromName: "Bob",
			timestamp: baseTs + 4_000 + GROUP_WINDOW_MS + 10_000,
		});

		const entries: TimelineEntry[] = [
			{
				kind: "transfer",
				id: img1.transferId,
				timestamp: img1.timestamp,
				item: img1,
			},
			{
				kind: "transfer",
				id: img2.transferId,
				timestamp: img2.timestamp,
				item: img2,
			},
			{
				kind: "transfer",
				id: imgBob.transferId,
				timestamp: imgBob.timestamp,
				item: imgBob,
			},
			{
				kind: "transfer",
				id: pdf.transferId,
				timestamp: pdf.timestamp,
				item: pdf,
			},
			{
				kind: "transfer",
				id: imgBobLater.transferId,
				timestamp: imgBobLater.timestamp,
				item: imgBobLater,
			},
			{
				kind: "message",
				id: "msg-1",
				timestamp: baseTs + 5_000,
				item: {
					id: "msg-1",
					roomId: "room-1",
					from: "bob",
					fromName: "Bob",
					mode: "SECURE",
					text: "arada mesaj",
					timestamp: baseTs + 5_000,
					status: "sent",
				},
			},
			{
				kind: "transfer",
				id: imgBobFarLater.transferId,
				timestamp: imgBobFarLater.timestamp,
				item: imgBobFarLater,
			},
		];

		const grouped = groupTimelineEntries(
			entries,
			isCollageCandidate,
			GROUP_WINDOW_MS,
		);
		assert.deepEqual(
			grouped.map((entry) => ({ kind: entry.kind, id: entry.id })),
			[
				{ kind: "image-batch", id: "img-a1" },
				{ kind: "image-batch", id: "img-b1" },
				{ kind: "transfer", id: "doc-1" },
				{ kind: "image-batch", id: "img-b2" },
				{ kind: "message", id: "msg-1" },
				{ kind: "image-batch", id: "img-b3" },
			],
		);
		if (grouped[0]?.kind === "image-batch") {
			assert.equal(grouped[0].items.length, 2);
		}
	});
});

describe("findOldestMessageCursor", () => {
	it("skips leading standalone transfers and system notices to select the first real message", () => {
		const baseTs = 1_700_000_000_000;
		const transferItem = makeTransfer({
			transferId: "file-hist-1",
			timestamp: baseTs,
		});
		const entries: TimelineEntry[] = [
			{
				kind: "transfer",
				id: transferItem.transferId,
				timestamp: transferItem.timestamp,
				item: transferItem,
			},
			{
				kind: "message",
				id: "sys-1",
				timestamp: baseTs + 500,
				item: {
					id: "sys-1",
					roomId: "room-1",
					from: "system",
					fromName: "Sistem",
					mode: "SECURE",
					text: "Odaya katıldınız.",
					timestamp: baseTs + 500,
					status: "sent",
					isSystem: true,
				},
			},
			{
				kind: "message",
				id: "msg-server-1",
				timestamp: baseTs + 1_000,
				item: {
					id: "msg-server-1",
					roomId: "room-1",
					from: "alice",
					fromName: "Alice",
					mode: "SECURE",
					text: "ilk gerçek mesaj",
					timestamp: baseTs + 1_000,
					status: "sent",
				},
			},
		];

		assert.deepEqual(findOldestMessageCursor(entries), {
			beforeId: "msg-server-1",
			beforeTimestamp: baseTs + 1_000,
		});
		assert.equal(findOldestMessageCursor(entries.slice(0, 2)), undefined);
		assert.equal(findOldestMessageCursor([]), undefined);
	});
});
