import { memo } from "react";
import {
	FailedUploadBatchCard,
	FileTransferCard,
	getTransferThumbnailUrl,
	InFlightUploadCard,
} from "@/features/files";
import { isSelfClientId } from "@/features/session";
import { isPreviewableImageFile } from "@/lib/file-classification";
import { cn } from "@/lib/utils";
import type { FileTransferItem } from "@/types/domain";
import { ImageCollage } from "../media/ImageCollage";
import { isAutoDownloadableImage } from "../store/chat-store";

export function isInlineCollageImage(transfer: FileTransferItem): boolean {
	if (!isPreviewableImageFile(transfer.fileName, transfer.mimeType)) {
		return false;
	}
	if (
		transfer.status === "completed" &&
		getTransferThumbnailUrl(transfer.transferId)
	) {
		return true;
	}
	return (
		isAutoDownloadableImage(transfer) &&
		(transfer.status === "pending" || transfer.status === "transferring")
	);
}

export interface MessageAttachmentsBlockProps {
	transfers: readonly FileTransferItem[];
	hasText: boolean;
	senderName: string;
	timestamp: number;
	currentClientId: string;
	isInspectorActive: boolean;
	inspectedEntryId: string | null;
	highlightedEntryId: string | null;
	onOpenGallery: (
		files: FileTransferItem[],
		initialIndex: number,
		senderName: string,
		timestamp: number,
	) => void;
	onInspect: (transferId: string) => void;
	onDownloadTransfer: (item: FileTransferItem) => void;
	onCancelTransfer: (transferId: string) => void;
	onCancelUploadBatch: (transferIds: string[]) => void;
	onRetryTransfer: (transferId: string) => void;
}

export const MessageAttachmentsBlock = memo(function MessageAttachmentsBlock({
	transfers,
	hasText,
	senderName,
	timestamp,
	currentClientId,
	isInspectorActive,
	inspectedEntryId,
	highlightedEntryId,
	onOpenGallery,
	onInspect,
	onDownloadTransfer,
	onCancelTransfer,
	onCancelUploadBatch,
	onRetryTransfer,
}: MessageAttachmentsBlockProps) {
	if (transfers.length === 0) {
		return null;
	}

	const hasInFlightUploadBatch = transfers.some(
		(item) => item.direction === "upload" && item.status === "transferring",
	);
	const activeUploadBatch = hasInFlightUploadBatch
		? transfers.filter(
				(item) => item.direction === "upload" && item.status !== "failed",
			)
		: [];
	const failedUploads = transfers.filter(
		(item) => item.direction === "upload" && item.status === "failed",
	);
	const failedUploadBatch = failedUploads.length > 1 ? failedUploads : [];
	const failedBatchIds = new Set(
		failedUploadBatch.map((item) => item.transferId),
	);

	const displayTransfers = (
		hasInFlightUploadBatch
			? transfers.filter(
					(item) => item.direction !== "upload" || item.status === "failed",
				)
			: transfers
	).filter((item) => !failedBatchIds.has(item.transferId));
	const imageTransfers = displayTransfers.filter((item) =>
		isInlineCollageImage(item),
	);
	const otherTransfers = displayTransfers.filter(
		(item) => !isInlineCollageImage(item),
	);

	return (
		<div className={cn("flex flex-col gap-2", hasText ? "mt-2" : "mt-1")}>
			{activeUploadBatch.length > 0 ? (
				<InFlightUploadCard
					items={activeUploadBatch}
					onCancel={() =>
						onCancelUploadBatch(
							activeUploadBatch.map((item) => item.transferId),
						)
					}
				/>
			) : null}

			{failedUploadBatch.length > 0 ? (
				<FailedUploadBatchCard
					items={failedUploadBatch}
					onRetryAll={() => {
						for (const item of failedUploadBatch) {
							onRetryTransfer(item.transferId);
						}
					}}
					onDismissAll={() =>
						onCancelUploadBatch(
							failedUploadBatch.map((item) => item.transferId),
						)
					}
				/>
			) : null}

			{imageTransfers.length > 0 ? (
				<ImageCollage
					images={imageTransfers}
					onOpenGallery={(imgs, initialIndex) =>
						onOpenGallery(imgs, initialIndex, senderName, timestamp)
					}
					onInspect={onInspect}
				/>
			) : null}

			{otherTransfers.map((transfer) => {
				const isTransferInspected =
					isInspectorActive && inspectedEntryId === transfer.transferId;
				return (
					<div
						key={transfer.transferId}
						data-entry-id={transfer.transferId}
						className={cn(
							"w-full max-w-lg rounded-2xl transition-colors",
							highlightedEntryId === transfer.transferId
								? "ring-2 ring-warning/60"
								: isTransferInspected
									? "ring-2 ring-primary/50"
									: undefined,
						)}
					>
						<FileTransferCard
							item={transfer}
							isOwn={isSelfClientId(transfer.from, currentClientId)}
							embedded
							onDownload={() => onDownloadTransfer(transfer)}
							onInspect={onInspect}
							onCancel={onCancelTransfer}
							onRetry={onRetryTransfer}
						/>
					</div>
				);
			})}
		</div>
	);
});
