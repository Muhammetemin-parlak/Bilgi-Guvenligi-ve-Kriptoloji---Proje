import type { SecurityMode } from "@kripto/protocol";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { memo } from "react";
import { Avatar } from "@/components/ui";
import { FileTransferCard, InFlightUploadCard } from "@/features/files";
import { isSelfClientId, resolveClientDisplayName } from "@/features/session";
import { formatFullDate, formatShortDate, formatTime } from "@/lib/formatters";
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

export interface TimelineImageBatchRowProps {
	entryId: string;
	from: string;
	fromName: string;
	mode: SecurityMode;
	timestamp: number;
	items: FileTransferItem[];
	isGrouped: boolean;
	addTopSpacing: boolean;
	isHighlighted: boolean;
	isInspected: boolean;
	currentClientId: string;
	currentDisplayName: string;
	sessionAvatarUrl?: string;
	senderAvatarUrl?: string;
	onOpenMemberProfile: (sender: {
		from: string;
		fromName: string;
		mode: SecurityMode;
	}) => void;
	onOpenGallery: (
		files: FileTransferItem[],
		initialIndex: number,
		senderName: string,
		timestamp: number,
	) => void;
	onInspect: (transferId: string) => void;
}

function shallowArrayEqual<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i += 1) {
		if (!Object.is(a[i], b[i])) return false;
	}
	return true;
}

function areImageBatchRowPropsEqual(
	prev: TimelineImageBatchRowProps,
	next: TimelineImageBatchRowProps,
): boolean {
	return (
		prev.entryId === next.entryId &&
		prev.from === next.from &&
		prev.fromName === next.fromName &&
		prev.mode === next.mode &&
		prev.timestamp === next.timestamp &&
		shallowArrayEqual(prev.items, next.items) &&
		prev.isGrouped === next.isGrouped &&
		prev.addTopSpacing === next.addTopSpacing &&
		prev.isHighlighted === next.isHighlighted &&
		prev.isInspected === next.isInspected &&
		prev.currentClientId === next.currentClientId &&
		prev.currentDisplayName === next.currentDisplayName &&
		prev.sessionAvatarUrl === next.sessionAvatarUrl &&
		prev.senderAvatarUrl === next.senderAvatarUrl &&
		prev.onOpenMemberProfile === next.onOpenMemberProfile &&
		prev.onOpenGallery === next.onOpenGallery &&
		prev.onInspect === next.onInspect
	);
}

export const TimelineImageBatchRow = memo(function TimelineImageBatchRow({
	entryId,
	from,
	fromName,
	mode,
	timestamp,
	items,
	isGrouped,
	addTopSpacing,
	isHighlighted,
	isInspected,
	currentClientId,
	currentDisplayName,
	sessionAvatarUrl,
	senderAvatarUrl,
	onOpenMemberProfile,
	onOpenGallery,
	onInspect,
}: TimelineImageBatchRowProps) {
	const isOwn = isSelfClientId(from, currentClientId);
	const senderName = resolveClientDisplayName(
		from,
		fromName,
		currentClientId,
		currentDisplayName,
	);
	const isSecure = mode === "SECURE";

	return (
		<article
			data-entry-id={entryId}
			className={cn(
				"group relative flex items-start gap-4 rounded-md px-4 py-1 hover:z-10 hover:bg-surface-3/40 focus-within:z-10",
				isHighlighted
					? "bg-warning/15 ring-1 ring-warning/40"
					: isInspected
						? "bg-primary/10 ring-1 ring-primary/35"
						: undefined,
				addTopSpacing && "mt-3.5",
			)}
		>
			{isGrouped ? (
				<span className="w-9 shrink-0 pt-1 text-right text-[13px] leading-6 text-muted-foreground opacity-0 group-hover:opacity-100">
					{formatTime(timestamp)}
				</span>
			) : (
				<button
					type="button"
					onClick={() => onOpenMemberProfile({ from, fromName, mode })}
					aria-label={`${senderName} profilini incele`}
					title="Profili incele"
					className="mt-0.5 shrink-0 cursor-pointer rounded-full transition-opacity hover:opacity-85"
				>
					<Avatar
						name={senderName}
						src={isOwn ? sessionAvatarUrl || undefined : senderAvatarUrl}
						size="md"
					/>
				</button>
			)}

			<div className="min-w-0 flex-1 pr-2">
				{!isGrouped ? (
					<div className="mb-1.5 flex flex-wrap items-center gap-2.5 text-[13px]">
						<button
							type="button"
							onClick={() => onOpenMemberProfile({ from, fromName, mode })}
							aria-label={`${senderName} profilini incele`}
							title="Profili incele"
							className="cursor-pointer font-semibold text-foreground transition-colors hover:underline"
						>
							{senderName}
						</button>
						<span
							title={formatFullDate(timestamp)}
							className="text-muted-foreground"
						>
							{formatShortDate(timestamp)} · {formatTime(timestamp)}
						</span>
						{isSecure ? (
							<span
								title="AES-128-GCM ile şifrelendi"
								className="inline-flex items-center text-success"
							>
								<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
							</span>
						) : (
							<span
								title="Düz metin olarak iletildi"
								className="inline-flex items-center text-warning"
							>
								<ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
							</span>
						)}
					</div>
				) : null}

				<ImageCollage
					images={items}
					onOpenGallery={(imgs, initialIndex) =>
						onOpenGallery(imgs, initialIndex, senderName, timestamp)
					}
					onInspect={onInspect}
				/>
			</div>
		</article>
	);
}, areImageBatchRowPropsEqual);
