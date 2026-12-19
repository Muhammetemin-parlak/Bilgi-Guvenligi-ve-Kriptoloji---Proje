import { Fragment } from "react";
import { getLocalDayKey } from "@/lib/formatters";
import type { ChatMessage, FileTransferItem } from "@/types/domain";
import { TimelineDayDivider } from "./TimelineDayDivider";
import { TimelineMessageRow } from "./TimelineMessageRow";
import { TimelineSystemMessage } from "./TimelineSystemMessage";
import {
	TimelineImageBatchRow,
	TimelineTransferRow,
} from "./TimelineTransferRow";
import {
	computeEntryGrouping,
	type DisplayTimelineEntry,
} from "./timeline-grouping";

const EMPTY_TRANSFERS: readonly FileTransferItem[] = [];

export interface ChatTimelineListProps {
	displayTimeline: readonly DisplayTimelineEntry[];
	attachmentsByMessageId: ReadonlyMap<string, FileTransferItem[]>;
	memberAvatarByClientId: ReadonlyMap<string, string | undefined>;
	groupWindowMs: number;
	currentClientId: string;
	sessionDisplayName: string;
	sessionAvatarUrl?: string;
	isInspectorActive: boolean;
	inspectedEntryId: string | null;
	highlightedEntryId: string | null;
	onOpenMemberProfile: (
		msg: Pick<ChatMessage, "from" | "fromName" | "mode">,
	) => void;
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

export function ChatTimelineList({
	displayTimeline,
	attachmentsByMessageId,
	memberAvatarByClientId,
	groupWindowMs,
	currentClientId,
	sessionDisplayName,
	sessionAvatarUrl,
	isInspectorActive,
	inspectedEntryId,
	highlightedEntryId,
	onOpenMemberProfile,
	onInspect,
	onRetryMessage,
	onDismissMessage,
	onOpenGallery,
	onDownloadTransfer,
	onCancelTransfer,
	onCancelUploadBatch,
	onRetryTransfer,
}: ChatTimelineListProps) {
	return (
		<>
			{displayTimeline.map((entry, index) => {
				const previous = index > 0 ? displayTimeline[index - 1] : undefined;
				const isNewDay =
					!previous ||
					getLocalDayKey(entry.timestamp) !==
						getLocalDayKey(previous.timestamp);
				const isInspected = isInspectorActive && inspectedEntryId === entry.id;
				const isHighlighted = highlightedEntryId === entry.id;

				if (entry.kind === "transfer") {
					return (
						<Fragment key={`${entry.kind}-${entry.id || index}`}>
							{isNewDay ? (
								<TimelineDayDivider
									timestamp={entry.timestamp}
									isFirst={index === 0}
								/>
							) : null}
							<TimelineTransferRow
								item={entry.item}
								currentClientId={currentClientId}
								currentDisplayName={sessionDisplayName}
								isHighlighted={isHighlighted}
								isInspected={isInspected}
								onOpenGallery={onOpenGallery}
								onInspect={onInspect}
								onDownloadTransfer={onDownloadTransfer}
								onCancel={onCancelTransfer}
								onRetry={onRetryTransfer}
							/>
						</Fragment>
					);
				}

				if (entry.kind === "image-batch") {
					const batchHighlighted =
						highlightedEntryId !== null &&
						entry.items.some((item) => item.transferId === highlightedEntryId);
					const batchInspected =
						isInspectorActive &&
						inspectedEntryId !== null &&
						entry.items.some((item) => item.transferId === inspectedEntryId);
					const { isGrouped, addTopSpacing } = computeEntryGrouping({
						authorId: entry.from,
						timestamp: entry.timestamp,
						previous,
						index,
						isNewDay,
						groupWindowMs,
					});
					const senderAvatarUrl =
						memberAvatarByClientId.get(entry.from) || undefined;

					return (
						<Fragment key={`${entry.kind}-${entry.id || index}`}>
							{isNewDay ? (
								<TimelineDayDivider
									timestamp={entry.timestamp}
									isFirst={index === 0}
								/>
							) : null}
							<TimelineImageBatchRow
								entryId={entry.id}
								from={entry.from}
								fromName={entry.fromName}
								mode={entry.mode}
								timestamp={entry.timestamp}
								items={entry.items}
								isGrouped={isGrouped}
								addTopSpacing={addTopSpacing}
								isHighlighted={batchHighlighted}
								isInspected={batchInspected}
								currentClientId={currentClientId}
								currentDisplayName={sessionDisplayName}
								sessionAvatarUrl={sessionAvatarUrl}
								senderAvatarUrl={senderAvatarUrl}
								onOpenMemberProfile={onOpenMemberProfile}
								onOpenGallery={onOpenGallery}
								onInspect={onInspect}
							/>
						</Fragment>
					);
				}

				const msg = entry.item;

				if (msg.isSystem) {
					return (
						<Fragment key={`${entry.kind}-${entry.id || index}`}>
							{isNewDay ? (
								<TimelineDayDivider
									timestamp={entry.timestamp}
									isFirst={index === 0}
								/>
							) : null}
							<TimelineSystemMessage message={msg} />
						</Fragment>
					);
				}

				const { isGrouped, addTopSpacing } = computeEntryGrouping({
					authorId: msg.from,
					timestamp: msg.timestamp,
					previous,
					index,
					isNewDay,
					groupWindowMs,
				});
				const senderAvatarUrl =
					memberAvatarByClientId.get(msg.from) || undefined;
				const messageAttachments =
					attachmentsByMessageId.get(msg.id) ?? EMPTY_TRANSFERS;
				const hasAttachments = messageAttachments.length > 0;

				return (
					<Fragment key={`${entry.kind}-${entry.id || index}`}>
						{isNewDay ? (
							<TimelineDayDivider
								timestamp={entry.timestamp}
								isFirst={index === 0}
							/>
						) : null}
						<TimelineMessageRow
							message={msg}
							attachments={messageAttachments}
							isGrouped={isGrouped}
							addTopSpacing={addTopSpacing}
							isHighlighted={isHighlighted}
							isInspected={isInspected}
							isInspectorActive={isInspectorActive}
							inspectedEntryId={
								hasAttachments && isInspectorActive ? inspectedEntryId : null
							}
							highlightedEntryId={hasAttachments ? highlightedEntryId : null}
							currentClientId={currentClientId}
							currentDisplayName={sessionDisplayName}
							sessionAvatarUrl={sessionAvatarUrl}
							senderAvatarUrl={senderAvatarUrl}
							onOpenMemberProfile={onOpenMemberProfile}
							onInspect={onInspect}
							onRetryMessage={onRetryMessage}
							onDismissMessage={onDismissMessage}
							onOpenGallery={onOpenGallery}
							onDownloadTransfer={onDownloadTransfer}
							onCancelTransfer={onCancelTransfer}
							onCancelUploadBatch={onCancelUploadBatch}
							onRetryTransfer={onRetryTransfer}
						/>
					</Fragment>
				);
			})}
		</>
	);
}
