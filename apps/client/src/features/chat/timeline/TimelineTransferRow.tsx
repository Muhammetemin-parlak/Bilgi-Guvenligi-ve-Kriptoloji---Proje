import { memo } from "react";
import { FileTransferCard, InFlightUploadCard } from "@/features/files";
import { isSelfClientId } from "@/features/session";
import { cn } from "@/lib/utils";
import type { FileTransferItem } from "@/types/domain";
import { ImageCollage } from "../media/ImageCollage";
import { isInlineCollageImage } from "./MessageAttachmentsBlock";

export interface TimelineTransferRowProps {
	item: FileTransferItem;
	currentClientId: string;
	currentDisplayName: string;
	isHighlighted: boolean;
	isInspected: boolean;
	onOpenGallery: (
		files: FileTransferItem[],
		initialIndex: number,
		senderName: string,
		timestamp: number,
	) => void;
	onInspect: (transferId: string) => void;
	onDownloadTransfer: (item: FileTransferItem) => void;
	onCancel: (transferId: string) => void;
	onRetry: (transferId: string) => void;
}

export const TimelineTransferRow = memo(function TimelineTransferRow({
	item,
	currentClientId,
	currentDisplayName,
	isHighlighted,
	isInspected,
	onOpenGallery,
	onInspect,
	onDownloadTransfer,
	onCancel,
	onRetry,
}: TimelineTransferRowProps) {
	const standaloneIsUploadInFlight =
		item.direction === "upload" && item.status === "transferring";
	const standaloneIsImage = isInlineCollageImage(item);
	const isOwn = isSelfClientId(item.from, currentClientId);
	const senderName = isOwn ? currentDisplayName : item.fromName;
	const presentedItem =
		senderName === item.fromName ? item : { ...item, fromName: senderName };

	return (
		<div
			data-entry-id={item.transferId}
			className={cn(
				"rounded-md py-2 pl-14 transition-colors",
				isHighlighted
					? "bg-warning/15 ring-1 ring-warning/40"
					: isInspected
						? "bg-primary/10 ring-1 ring-primary/35"
						: undefined,
			)}
		>
			{standaloneIsUploadInFlight ? (
				<InFlightUploadCard
					items={[item]}
					onCancel={() => onCancel(item.transferId)}
				/>
			) : standaloneIsImage ? (
				<ImageCollage
					images={[item]}
					onOpenGallery={(imgs, initialIndex) =>
						onOpenGallery(imgs, initialIndex, senderName, item.timestamp)
					}
					onInspect={onInspect}
				/>
			) : (
				<FileTransferCard
					item={presentedItem}
					isOwn={isOwn}
					onDownload={() => onDownloadTransfer(item)}
					onInspect={onInspect}
					onCancel={onCancel}
					onRetry={onRetry}
				/>
			)}
		</div>
	);
});
