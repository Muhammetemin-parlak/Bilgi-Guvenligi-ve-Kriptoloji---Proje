import { useSelector } from "@tanstack/react-store";
import { ArrowDown } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	setRightPanel,
	setSearchPanelOpen,
	toggleRightPanel,
	toggleRoomsPanel,
	workspaceUiStore,
} from "@/app/workspace-ui-store";
import { Button, ScrollArea } from "@/components/ui";
import { triggerTransferFileDownload } from "@/features/files";
import { MemberProfileDialog } from "@/features/members";
import {
	ensureRoomLifetime,
	roomStore,
	useRoom,
	useRoomMembers,
} from "@/features/rooms";
import { isSelfClientId, sessionStore } from "@/features/session";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import type { ChatMessage, FileTransferItem, RoomMember } from "@/types/domain";
import {
	ChatComposer,
	type ChatComposerHandle,
	type ChatComposerSubmitPayload,
} from "../composer/ChatComposer";
import { useFileDropOverlay } from "../composer/useFileDropOverlay";
import { useRoomMessages, useRoomTransfers } from "../hooks/useRoomChatData";
import {
	type ImageLightboxGalleryState,
	ImageLightboxModal,
} from "../media/ImageLightboxModal";
import {
	cancelFileTransfer,
	cancelUploadBatch,
	chatStore,
	dismissFailedMessage,
	inspectTimelineEntry,
	loadInitialRoomHistory,
	retryFileTransfer,
	retryMessage,
	sendMessageWithAttachments,
	startFileDownload,
} from "../store/chat-store";
import { chatUiStore } from "../store/chat-ui-store";
import { ChatDropOverlay } from "./ChatDropOverlay";
import { ChatHeaderBar } from "./ChatHeaderBar";
import { ChatTimelineList } from "./ChatTimelineList";
import { isInlineCollageImage } from "./MessageAttachmentsBlock";
import { TimelineHistoryHeader } from "./TimelineHistoryHeader";
import { groupTimelineEntries } from "./timeline-grouping";
import { type TimelineEntry, useTimelineScroll } from "./useTimelineScroll";

const GROUP_WINDOW_MS = 5 * 60 * 1000;

export interface ChatWorkspaceProps {
	roomId: string;
	onPreloadInspector?: () => void;
}

export function ChatWorkspace({
	roomId,
	onPreloadInspector,
}: ChatWorkspaceProps) {
	const room = useRoom(roomId);
	const isRoomsPanelOpen = useSelector(
		workspaceUiStore,
		(state) => state.isRoomsPanelOpen,
	);
	const rightPanel = useSelector(workspaceUiStore, (state) => state.rightPanel);
	const isSearchPanelOpen = useSelector(
		workspaceUiStore,
		(state) => state.isSearchPanelOpen,
	);
	const inspectedEntryId = useSelector(
		chatStore,
		(state) => state.inspectedEntryId,
	);
	const messages = useRoomMessages(roomId);
	const transfers = useRoomTransfers(roomId);
	const members = useRoomMembers(roomId);
	const memberAvatarByClientId = useMemo(
		() =>
			new Map(
				members.map(
					(member) =>
						[member.clientId, resolveRelayAssetUrl(member.avatarUrl)] as const,
				),
			),
		[members],
	);
	const currentClientId = useSelector(sessionStore, (state) => state.clientId);
	const sessionMethod = useSelector(sessionStore, (state) => state.method);
	const sessionAvatarUrl = useSelector(
		sessionStore,
		(state) => state.avatarUrl,
	);
	const sessionDisplayName = useSelector(
		sessionStore,
		(state) => state.displayName,
	);
	const sessionStatus = useSelector(sessionStore, (state) => state.status);
	const isJoinedRoom = useSelector(roomStore, (state) =>
		state.joinedRoomIds.includes(roomId),
	);
	const isRelayRoomSynced = useSelector(
		roomStore,
		(state) => state.relaySyncedRoomId === roomId,
	);
	const isInitialHistoryLoaded = useSelector(chatStore, (state) =>
		Boolean(state.initialHistoryLoadedByRoom[roomId]),
	);
	const roomExpiresAt = useSelector(
		roomStore,
		(state) => state.roomExpiresAtByRoom[roomId] ?? null,
	);
	const jumpTarget = useSelector(chatStore, (state) => state.jumpTarget);
	const isLoadingHistory = useSelector(chatStore, (state) =>
		Boolean(state.isLoadingHistoryByRoom[roomId]),
	);
	const hasMoreHistory = useSelector(chatStore, (state) =>
		Boolean(state.hasMoreHistoryByRoom[roomId]),
	);
	const unreadCount = useSelector(
		chatUiStore,
		(state) => state.rooms[roomId]?.unreadCount ?? 0,
	);

	const [selectedMember, setSelectedMember] = useState<RoomMember | null>(null);
	const [galleryState, setGalleryState] =
		useState<ImageLightboxGalleryState | null>(null);
	const reduceMotion = useReducedMotion() ?? false;
	const composerRef = useRef<ChatComposerHandle | null>(null);

	useEffect(() => {
		ensureRoomLifetime(roomId);
	}, [roomId]);

	useEffect(() => {
		if (
			sessionStatus !== "connected" ||
			!isJoinedRoom ||
			!isRelayRoomSynced ||
			isInitialHistoryLoaded
		) {
			return;
		}
		void loadInitialRoomHistory(roomId);
	}, [
		isInitialHistoryLoaded,
		isJoinedRoom,
		isRelayRoomSynced,
		roomId,
		sessionStatus,
	]);

	const { attachmentsByMessageId, linkedTransferIds } = useMemo(() => {
		const byId = new Map<string, FileTransferItem>();
		for (const transfer of transfers) {
			byId.set(transfer.transferId, transfer);
		}
		const linked = new Set<string>();
		const byMessageId = new Map<string, FileTransferItem[]>();
		for (const msg of messages) {
			if (!msg.attachmentIds || msg.attachmentIds.length === 0) {
				continue;
			}
			const resolved: FileTransferItem[] = [];
			for (const id of msg.attachmentIds) {
				const transfer = byId.get(id);
				if (transfer) {
					linked.add(id);
					resolved.push(transfer);
				}
			}
			if (resolved.length > 0) {
				byMessageId.set(msg.id, resolved);
			}
		}
		return { attachmentsByMessageId: byMessageId, linkedTransferIds: linked };
	}, [messages, transfers]);

	const timeline = useMemo<TimelineEntry[]>(() => {
		const entries: TimelineEntry[] = [
			...messages.map((item) => ({
				kind: "message" as const,
				id: item.id,
				timestamp: item.timestamp,
				item,
			})),
			...transfers
				.filter((item) => !linkedTransferIds.has(item.transferId))
				.map((item) => ({
					kind: "transfer" as const,
					id: item.transferId,
					timestamp: item.timestamp,
					item,
				})),
		];
		entries.sort((a, b) => a.timestamp - b.timestamp);
		return entries;
	}, [messages, transfers, linkedTransferIds]);

	const displayTimeline = useMemo(
		() => groupTimelineEntries(timeline, isInlineCollageImage, GROUP_WINDOW_MS),
		[timeline],
	);

	const {
		timelineEndRef,
		timelineContainerRef,
		scrollViewportRef,
		composerOverlayRef,
		highlightedEntryId,
		handleTimelineScroll,
		handleJumpToLatest,
	} = useTimelineScroll({
		roomId,
		timeline,
		jumpTarget,
		isLoadingHistory,
		hasMoreHistory,
		unreadCount,
		reduceMotion,
		currentClientId,
	});

	const handleStageDroppedFiles = useCallback((droppedFiles: File[]) => {
		composerRef.current?.stageFiles(droppedFiles);
		composerRef.current?.focus();
	}, []);

	const {
		isDraggingFiles,
		handleDragEnter,
		handleDragOver,
		handleDragLeave,
		handleDrop,
		handleOverlayDrop,
		handleDropzoneFiles,
	} = useFileDropOverlay({ onFilesDropped: handleStageDroppedFiles });

	const handleComposerSubmit = useCallback(
		({ text, files, encryption }: ChatComposerSubmitPayload) => {
			const messageMode = encryption === "NONE" ? "INSECURE" : "SECURE";
			const aesEngine = encryption === "NONE" ? undefined : encryption;
			sendMessageWithAttachments(roomId, {
				text,
				files,
				modeOverride: messageMode,
				aesEngine,
			});
		},
		[roomId],
	);

	const handleToggleRooms = useCallback(() => {
		toggleRoomsPanel();
	}, []);

	const handleToggleInspector = useCallback(() => {
		if (workspaceUiStore.state.isSearchPanelOpen) {
			setSearchPanelOpen(false);
			setRightPanel("inspector");
			return;
		}
		toggleRightPanel("inspector");
	}, []);

	const handleOpenMemberProfile = useCallback(
		(msg: Pick<ChatMessage, "from" | "fromName" | "mode">) => {
			const normalizedName = msg.fromName.trim().toLocaleLowerCase("tr-TR");
			const isOwnMsg = isSelfClientId(msg.from, currentClientId);
			const matched = members.find((member) => {
				if (member.clientId === msg.from) return true;
				if (isOwnMsg && isSelfClientId(member.clientId, currentClientId)) {
					return true;
				}
				return (
					normalizedName.length > 0 &&
					member.name.trim().toLocaleLowerCase("tr-TR") === normalizedName
				);
			});

			if (matched) {
				setSelectedMember(
					isOwnMsg
						? {
								...matched,
								clientId: currentClientId || matched.clientId,
								name: sessionDisplayName,
								avatarUrl: sessionAvatarUrl || undefined,
								secure: msg.mode === "SECURE",
								method: msg.mode === "SECURE" ? sessionMethod : null,
							}
						: matched,
				);
				return;
			}

			setSelectedMember({
				clientId: isOwnMsg ? currentClientId || "self" : msg.from,
				name: isOwnMsg ? sessionDisplayName : msg.fromName || "Kullanıcı",
				...(isOwnMsg && sessionAvatarUrl
					? { avatarUrl: sessionAvatarUrl }
					: {}),
				secure: msg.mode === "SECURE",
				method: msg.mode === "SECURE" ? sessionMethod : null,
				online: false,
			});
		},
		[
			currentClientId,
			members,
			sessionAvatarUrl,
			sessionDisplayName,
			sessionMethod,
		],
	);

	const handleOpenGallery = useCallback(
		(
			files: FileTransferItem[],
			initialIndex: number,
			senderName: string,
			timestamp: number,
		) => {
			setGalleryState({ files, initialIndex, senderName, timestamp });
		},
		[],
	);

	const handleInspectEntry = useCallback((entryId: string) => {
		inspectTimelineEntry(entryId);
	}, []);

	const handleRetryMessage = useCallback(
		(messageId: string) => {
			retryMessage(roomId, messageId);
		},
		[roomId],
	);

	const handleDismissMessage = useCallback(
		(messageId: string) => {
			dismissFailedMessage(roomId, messageId);
		},
		[roomId],
	);

	const handleDownloadTransfer = useCallback(
		(item: FileTransferItem) => {
			if (!triggerTransferFileDownload(item)) {
				startFileDownload(roomId, item.transferId);
			}
		},
		[roomId],
	);

	const handleCancelTransfer = useCallback(
		(transferId: string) => {
			cancelFileTransfer(roomId, transferId);
		},
		[roomId],
	);

	const handleCancelUploadBatch = useCallback(
		(transferIds: string[]) => {
			cancelUploadBatch(roomId, transferIds);
		},
		[roomId],
	);

	const handleRetryTransfer = useCallback(
		(transferId: string) => {
			retryFileTransfer(roomId, transferId);
		},
		[roomId],
	);

	const handleCloseGallery = useCallback(() => {
		setGalleryState(null);
	}, []);

	const handleMemberDialogOpenChange = useCallback((open: boolean) => {
		if (!open) {
			setSelectedMember(null);
		}
	}, []);

	const isInspectorActive = rightPanel === "inspector" && !isSearchPanelOpen;

	return (
		<div className="flex h-full min-w-0 flex-1 flex-col bg-surface-1">
			<ChatHeaderBar
				roomId={roomId}
				isRoomsPanelOpen={isRoomsPanelOpen}
				onToggleRoomsPanel={handleToggleRooms}
				roomExpiresAt={roomExpiresAt}
				activeRightPanel={rightPanel}
				onToggleInspectorPanel={handleToggleInspector}
				onPreloadInspector={onPreloadInspector}
			/>

			<section
				aria-label="Sohbet alanı"
				className="relative min-h-0 flex-1"
				onDragEnter={handleDragEnter}
				onDragOver={handleDragOver}
				onDragLeave={handleDragLeave}
				onDrop={handleDrop}
			>
				<ScrollArea
					className="h-full w-full"
					viewportClassName="px-3 pt-5 pb-24"
					viewportRef={scrollViewportRef}
					onScroll={handleTimelineScroll}
					label="Mesaj akışı"
				>
					<div
						ref={timelineContainerRef}
						className="flex min-h-full flex-col justify-end"
					>
						<TimelineHistoryHeader
							isLoading={isLoadingHistory}
							hasMore={hasMoreHistory}
							hasEntries={timeline.length > 0}
							roomName={room?.name ?? "Bu oda"}
							isPrivate={room?.visibility === "private"}
							description={room?.description}
						/>
						<ChatTimelineList
							displayTimeline={displayTimeline}
							attachmentsByMessageId={attachmentsByMessageId}
							memberAvatarByClientId={memberAvatarByClientId}
							groupWindowMs={GROUP_WINDOW_MS}
							currentClientId={currentClientId}
							sessionDisplayName={sessionDisplayName}
							sessionAvatarUrl={resolveRelayAssetUrl(sessionAvatarUrl)}
							isInspectorActive={isInspectorActive}
							inspectedEntryId={inspectedEntryId}
							highlightedEntryId={highlightedEntryId}
							onOpenMemberProfile={handleOpenMemberProfile}
							onInspect={handleInspectEntry}
							onRetryMessage={handleRetryMessage}
							onDismissMessage={handleDismissMessage}
							onOpenGallery={handleOpenGallery}
							onDownloadTransfer={handleDownloadTransfer}
							onCancelTransfer={handleCancelTransfer}
							onCancelUploadBatch={handleCancelUploadBatch}
							onRetryTransfer={handleRetryTransfer}
						/>
						<div ref={timelineEndRef} />
					</div>
				</ScrollArea>

				<div
					ref={composerOverlayRef}
					data-chat-composer-overlay
					className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 p-3"
				>
					{unreadCount > 0 ? (
						<Button
							type="button"
							variant="secondary"
							size="sm"
							onClick={handleJumpToLatest}
							className="pointer-events-auto rounded-full shadow-lg"
							aria-label={`Son mesajlara git, ${unreadCount} yeni mesaj`}
						>
							<ArrowDown className="h-4 w-4" aria-hidden="true" />
							<span>Yeni mesajlar · {unreadCount}</span>
						</Button>
					) : null}
					<div className="pointer-events-auto w-full">
						<ChatComposer
							ref={composerRef}
							roomId={roomId}
							onSubmit={handleComposerSubmit}
						/>
					</div>
				</div>

				<ChatDropOverlay
					open={isDraggingFiles}
					reduceMotion={reduceMotion}
					onOverlayDrop={handleOverlayDrop}
					onFilesChange={handleDropzoneFiles}
				/>
			</section>

			<MemberProfileDialog
				member={selectedMember}
				onOpenChange={handleMemberDialogOpenChange}
			/>

			<ImageLightboxModal
				galleryState={galleryState}
				onClose={handleCloseGallery}
				onDownload={handleDownloadTransfer}
				onInspect={handleInspectEntry}
			/>
		</div>
	);
}
