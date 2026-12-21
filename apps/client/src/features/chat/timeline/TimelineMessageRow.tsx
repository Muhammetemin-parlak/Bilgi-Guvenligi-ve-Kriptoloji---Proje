import {
	Info,
	Radar,
	RotateCw,
	ShieldAlert,
	ShieldCheck,
	X,
} from "lucide-react";
import { memo, useState } from "react";
import { DetailsPopoverContent } from "@/components/DetailsPopoverContent";
import { ErrorStatusTrigger } from "@/components/ErrorHoverCard";
import {
	Avatar,
	Button,
	CopyButton,
	Popover,
	PopoverTrigger,
	TextShimmer,
} from "@/components/ui";
import { isSelfClientId, resolveClientDisplayName } from "@/features/session";
import { formatTransferSecurityMode } from "@/lib/crypto-labels";
import { formatFullDate, formatShortDate, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { ChatMessage, FileTransferItem } from "@/types/domain";
import { MessageAttachmentsBlock } from "./MessageAttachmentsBlock";

export interface TimelineMessageRowProps {
	message: ChatMessage;
	attachments: readonly FileTransferItem[];
	isGrouped: boolean;
	addTopSpacing: boolean;
	isHighlighted: boolean;
	isInspected: boolean;
	isInspectorActive: boolean;
	inspectedEntryId: string | null;
	highlightedEntryId: string | null;
	currentClientId: string;
	currentDisplayName: string;
	sessionAvatarUrl?: string;
	senderAvatarUrl?: string;
	onOpenMemberProfile: (message: ChatMessage) => void;
	onInspect: (entryId: string) => void;
	onRetryMessage: (messageId: string) => void;
	onDismissMessage: (messageId: string) => void;
	onOpenGallery: (
		files: FileTransferItem[],
		initialIndex: number,
		senderName: string,
		timestamp: number,
	) => void;
	onDownloadTransfer: (item: FileTransferItem) => void;
	onCancelTransfer: (transferId: string) => void;
	onCancelUploadBatch: (transferIds: string[]) => void;
	onRetryTransfer: (transferId: string) => void;
}

function shallowArrayEqual<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i += 1) {
		if (!Object.is(a[i], b[i])) return false;
	}
	return true;
}

function areMessageRowPropsEqual(
	prev: TimelineMessageRowProps,
	next: TimelineMessageRowProps,
): boolean {
	return (
		prev.message === next.message &&
		shallowArrayEqual(prev.attachments, next.attachments) &&
		prev.isGrouped === next.isGrouped &&
		prev.addTopSpacing === next.addTopSpacing &&
		prev.isHighlighted === next.isHighlighted &&
		prev.isInspected === next.isInspected &&
		prev.isInspectorActive === next.isInspectorActive &&
		prev.inspectedEntryId === next.inspectedEntryId &&
		prev.highlightedEntryId === next.highlightedEntryId &&
		prev.currentClientId === next.currentClientId &&
		prev.currentDisplayName === next.currentDisplayName &&
		prev.sessionAvatarUrl === next.sessionAvatarUrl &&
		prev.senderAvatarUrl === next.senderAvatarUrl &&
		prev.onOpenMemberProfile === next.onOpenMemberProfile &&
		prev.onInspect === next.onInspect &&
		prev.onRetryMessage === next.onRetryMessage &&
		prev.onDismissMessage === next.onDismissMessage &&
		prev.onOpenGallery === next.onOpenGallery &&
		prev.onDownloadTransfer === next.onDownloadTransfer &&
		prev.onCancelTransfer === next.onCancelTransfer &&
		prev.onCancelUploadBatch === next.onCancelUploadBatch &&
		prev.onRetryTransfer === next.onRetryTransfer
	);
}

export const TimelineMessageRow = memo(function TimelineMessageRow({
	message,
	attachments,
	isGrouped,
	addTopSpacing,
	isHighlighted,
	isInspected,
	isInspectorActive,
	inspectedEntryId,
	highlightedEntryId,
	currentClientId,
	currentDisplayName,
	sessionAvatarUrl,
	senderAvatarUrl,
	onOpenMemberProfile,
	onInspect,
	onRetryMessage,
	onDismissMessage,
	onOpenGallery,
	onDownloadTransfer,
	onCancelTransfer,
	onCancelUploadBatch,
	onRetryTransfer,
}: TimelineMessageRowProps) {
	const [showInfo, setShowInfo] = useState(false);
	const isSecure = message.mode === "SECURE";
	const securityModeText = formatTransferSecurityMode(
		message.mode,
		message.aesEngine,
	);
	const senderName = resolveClientDisplayName(
		message.from,
		message.fromName,
		currentClientId,
		currentDisplayName,
	);
	const isOwn = isSelfClientId(message.from, currentClientId);
	const isFailed = message.status === "failed";
	const errorReason = message.errorReason ?? "Mesaj gönderilemedi.";
	const statusText = isFailed
		? "Gönderilemedi"
		: message.status === "sending"
			? "Gönderiliyor"
			: "İletildi";

	const failedInlineControls = isFailed ? (
		<span className="inline-flex items-center gap-1 align-middle">
			<ErrorStatusTrigger
				reason={errorReason}
				label="Gönderilemedi"
				className="cursor-pointer text-[13px] font-medium text-destructive/90 hover:text-destructive hover:opacity-100"
			/>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={() => onRetryMessage(message.id)}
				aria-label="Tekrar gönder"
				title="Tekrar gönder"
				className="h-6 min-h-0 w-6 p-0 text-muted-foreground hover:bg-surface-3 hover:text-foreground"
			>
				<RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={() => onDismissMessage(message.id)}
				aria-label="Gönderme, kaldır"
				title="Kaldır"
				className="h-6 min-h-0 w-6 p-0 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
			>
				<X className="h-3.5 w-3.5" aria-hidden="true" />
			</Button>
		</span>
	) : null;

	return (
		<article
			data-entry-id={message.id}
			className={cn(
				"group relative flex items-start gap-4 rounded-md px-4 py-0.5 hover:z-10 hover:bg-surface-3/40 focus-within:z-10",
				isHighlighted
					? "bg-warning/15 ring-1 ring-warning/40"
					: isInspected
						? "bg-primary/10 ring-1 ring-primary/35"
						: undefined,
				addTopSpacing && "mt-3.5",
			)}
		>
			{isGrouped ? (
				<span className="w-9 shrink-0 text-right text-[13px] leading-6 text-muted-foreground opacity-0 group-hover:opacity-100">
					{formatTime(message.timestamp)}
				</span>
			) : (
				<button
					type="button"
					onClick={() => onOpenMemberProfile(message)}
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
					<div className="mb-0.5 flex flex-wrap items-center gap-2.5 text-[13px]">
						<button
							type="button"
							onClick={() => onOpenMemberProfile(message)}
							aria-label={`${senderName} profilini incele`}
							title="Profili incele"
							className="cursor-pointer font-semibold text-foreground transition-colors hover:underline"
						>
							{senderName}
						</button>
						<span
							title={formatFullDate(message.timestamp)}
							className="text-muted-foreground"
						>
							{formatShortDate(message.timestamp)} ·{" "}
							{formatTime(message.timestamp)}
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

				{message.text ? (
					message.status === "sending" ? (
						<TextShimmer
							as="p"
							active
							className="text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-foreground select-none"
						>
							{message.text}
						</TextShimmer>
					) : isFailed ? (
						<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
							<p className="min-w-0 text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-muted-foreground">
								{message.text}
							</p>
							{failedInlineControls}
						</div>
					) : (
						<p className="text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-foreground transition-colors">
							{message.text}
						</p>
					)
				) : null}

				{attachments.length > 0 ? (
					<MessageAttachmentsBlock
						transfers={attachments}
						hasText={Boolean(message.text)}
						senderName={senderName}
						timestamp={message.timestamp}
						currentClientId={currentClientId}
						isInspectorActive={isInspectorActive}
						inspectedEntryId={inspectedEntryId}
						highlightedEntryId={highlightedEntryId}
						onOpenGallery={onOpenGallery}
						onInspect={onInspect}
						onDownloadTransfer={onDownloadTransfer}
						onCancelTransfer={onCancelTransfer}
						onCancelUploadBatch={onCancelUploadBatch}
						onRetryTransfer={onRetryTransfer}
					/>
				) : null}

				{isFailed && !message.text ? (
					<div className="mt-1.5">{failedInlineControls}</div>
				) : null}
			</div>

			{(message.status === "sent" || isFailed) &&
			message.text.trim().length > 0 ? (
				<div
					className={cn(
						"pointer-events-none absolute top-0 right-3 z-20 flex -translate-y-1/2 items-center gap-0.5 rounded-[var(--radius-control)] border border-border bg-surface-3 p-0.5 opacity-0 shadow-md group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
						showInfo && "pointer-events-auto opacity-100",
					)}
				>
					<Popover open={showInfo} onOpenChange={setShowInfo} modal={false}>
						<PopoverTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								aria-label="Mesaj ayrıntıları"
								title="Mesaj ayrıntıları"
								className={cn(
									"h-7 w-7 px-0 text-muted-foreground hover:text-foreground",
									showInfo && "text-foreground",
								)}
							>
								<Info className="h-3.5 w-3.5" />
							</Button>
						</PopoverTrigger>
						<DetailsPopoverContent
							ariaLabel="Mesaj ayrıntıları"
							width="min(22rem, calc(100vw - 24px))"
						>
							<dt className="text-muted-foreground">Güvenlik Modu</dt>
							<dd className="min-w-0 truncate text-right font-medium text-foreground">
								{securityModeText}
							</dd>
							<dt className="text-muted-foreground">Gönderen</dt>
							<dd className="min-w-0 truncate text-right text-foreground">
								{senderName}
							</dd>
							<dt className="text-muted-foreground">Zaman</dt>
							<dd className="min-w-0 truncate text-right text-foreground">
								{formatFullDate(message.timestamp)}
							</dd>
							<dt className="text-muted-foreground">Mesaj Kimliği</dt>
							<dd className="flex min-w-0 items-center justify-end gap-1.5 text-foreground">
								<span className="min-w-0 truncate" title={message.id}>
									{message.id}
								</span>
								<CopyButton
									value={message.id}
									label="Kopyala"
									iconOnly
									variant="plain"
									className="-my-1.5 h-6 w-6 shrink-0"
								/>
							</dd>
							<dt className="text-muted-foreground">Durum</dt>
							<dd
								className={cn(
									"min-w-0 truncate text-right",
									isFailed ? "text-destructive" : "text-foreground",
								)}
							>
								{statusText}
							</dd>
							{isFailed ? (
								<>
									<dt className="text-muted-foreground">Hata</dt>
									<dd className="min-w-0 break-words text-right text-destructive">
										{errorReason}
									</dd>
								</>
							) : null}
						</DetailsPopoverContent>
					</Popover>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => onInspect(message.id)}
						aria-label="Mesaj çerçevesini incele"
						title="Çerçeveyi incele"
						className={cn(
							"h-7 w-7 px-0 text-muted-foreground hover:text-foreground",
							isInspected && "text-primary hover:text-primary",
						)}
					>
						<Radar className="h-3.5 w-3.5" />
					</Button>
				</div>
			) : null}
		</article>
	);
}, areMessageRowPropsEqual);
