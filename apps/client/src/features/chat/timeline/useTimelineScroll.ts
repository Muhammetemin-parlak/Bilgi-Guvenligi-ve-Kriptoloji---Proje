import {
	type UIEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { isSelfClientId } from "@/features/session";
import { useResizeObserver } from "@/hooks";
import type { TimelineEntry } from "@/types/domain";
import { hasMoreRoomHistory, loadOlderHistory } from "../store/chat-store";
import { chatUiStore, updateChatRoomUi } from "../store/chat-ui-store";
import { findOldestMessageCursor } from "./timeline-grouping";

export type { TimelineEntry };

export interface UseTimelineScrollOptions {
	roomId: string;
	timeline: readonly TimelineEntry[];
	jumpTarget: { id: string; nonce: number } | null;
	isLoadingHistory: boolean;
	hasMoreHistory: boolean;
	unreadCount: number;
	reduceMotion: boolean;
	currentClientId: string;
}

export function useTimelineScroll({
	roomId,
	timeline,
	jumpTarget,
	isLoadingHistory,
	hasMoreHistory,
	unreadCount,
	reduceMotion,
	currentClientId,
}: UseTimelineScrollOptions) {
	const [highlightedEntryId, setHighlightedEntryId] = useState<string | null>(
		null,
	);

	const timelineEndRef = useRef<HTMLDivElement | null>(null);
	const timelineContainerRef = useRef<HTMLDivElement | null>(null);
	const scrollViewportRef = useRef<HTMLDivElement | null>(null);
	const composerOverlayRef = useRef<HTMLDivElement | null>(null);

	const isNearBottomRef = useRef(
		chatUiStore.state.rooms[roomId]?.isFollowing ?? true,
	);
	const pendingPrependAnchorRef = useRef<{
		scrollHeight: number;
		scrollTop: number;
		stickToBottom: boolean;
	} | null>(null);
	const lastBottomEntryRef = useRef<{
		roomId: string;
		id: string | null;
	}>({
		roomId,
		id: chatUiStore.state.rooms[roomId]?.lastTimelineEntryId ?? null,
	});
	const initializedTimelineRoomRef = useRef<string | null>(null);
	const lastAutoLoadCursorKeyRef = useRef<string | null>(null);

	// Keep scroll viewport bottom padding synced with the floating composer height
	useResizeObserver(
		composerOverlayRef,
		(overlay) => {
			const viewport = scrollViewportRef.current;
			if (!viewport) return;
			viewport.style.paddingBottom = `${Math.ceil(overlay.getBoundingClientRect().height)}px`;
		},
		{ layout: true, fireImmediately: true },
	);

	// Keep pinned to bottom when images/attachments expand after upload completes
	useResizeObserver(timelineContainerRef, () => {
		const viewport = scrollViewportRef.current;
		if (
			!viewport ||
			!isNearBottomRef.current ||
			pendingPrependAnchorRef.current
		) {
			return;
		}
		viewport.scrollTop = viewport.scrollHeight;
	});

	// Scroll to and temporarily highlight jump targets from search or inspector
	useEffect(() => {
		if (!jumpTarget) {
			return;
		}
		const targetEl = timelineContainerRef.current?.querySelector(
			`[data-entry-id="${CSS.escape(jumpTarget.id)}"]`,
		);
		if (targetEl instanceof HTMLElement) {
			targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
			setHighlightedEntryId(jumpTarget.id);
			const timer = window.setTimeout(() => {
				setHighlightedEntryId((current) =>
					current === jumpTarget.id ? null : current,
				);
			}, 1800);
			return () => window.clearTimeout(timer);
		}
	}, [jumpTarget]);

	const handleLoadOlderHistory = useCallback(() => {
		if (!hasMoreRoomHistory(roomId)) {
			return;
		}
		const viewport = scrollViewportRef.current;
		if (viewport) {
			pendingPrependAnchorRef.current = {
				scrollHeight: viewport.scrollHeight,
				scrollTop: viewport.scrollTop,
				stickToBottom:
					isNearBottomRef.current &&
					viewport.scrollHeight <= viewport.clientHeight + 48,
			};
		}
		const cursor = findOldestMessageCursor(timeline);
		void loadOlderHistory(roomId, { limit: 30, cursor });
	}, [roomId, timeline]);

	const handleTimelineScroll = useCallback(
		(event: UIEvent<HTMLDivElement>) => {
			const viewport = event.currentTarget;
			const distanceFromBottom =
				viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
			isNearBottomRef.current = distanceFromBottom < 100;
			if (isNearBottomRef.current && unreadCount > 0) {
				updateChatRoomUi(roomId, (state) => ({
					...state,
					unreadCount: 0,
				}));
			}

			if (isLoadingHistory || !hasMoreHistory) {
				return;
			}
			const isScrollable = viewport.scrollHeight > viewport.clientHeight + 24;
			if (isScrollable && viewport.scrollTop <= 60) {
				handleLoadOlderHistory();
			}
		},
		[
			handleLoadOlderHistory,
			hasMoreHistory,
			isLoadingHistory,
			roomId,
			unreadCount,
		],
	);

	// Preserve scroll position after older history items are prepended
	useLayoutEffect(() => {
		if (isLoadingHistory || !pendingPrependAnchorRef.current) {
			return;
		}
		const viewport = scrollViewportRef.current;
		const anchor = pendingPrependAnchorRef.current;
		pendingPrependAnchorRef.current = null;
		if (!viewport) {
			return;
		}
		if (anchor.stickToBottom) {
			isNearBottomRef.current = true;
			timelineEndRef.current?.scrollIntoView({ behavior: "auto" });
			return;
		}
		const delta = viewport.scrollHeight - anchor.scrollHeight;
		if (delta > 0) {
			viewport.scrollTop = anchor.scrollTop + delta;
		}
	}, [isLoadingHistory]);

	const newestEntry =
		timeline.length > 0 ? timeline[timeline.length - 1] : null;
	const newestEntryId = newestEntry?.id ?? null;
	const newestEntryIsSelf = newestEntry
		? isSelfClientId(newestEntry.item.from, currentClientId)
		: false;
	const newestEntryIsIncoming =
		newestEntry !== null &&
		!newestEntryIsSelf &&
		!(newestEntry.kind === "message" && newestEntry.item.isSystem);

	// Restore persisted scroll anchor or snap to bottom when entering a room
	useLayoutEffect(() => {
		if (
			timeline.length === 0 ||
			initializedTimelineRoomRef.current === roomId
		) {
			return;
		}
		const viewport = scrollViewportRef.current;
		if (!viewport) {
			return;
		}

		const savedState = chatUiStore.state.rooms[roomId];
		pendingPrependAnchorRef.current = null;
		isNearBottomRef.current = savedState?.isFollowing ?? true;
		const anchor = savedState?.timelineAnchor;
		const anchorElement = anchor
			? timelineContainerRef.current?.querySelector(
					`[data-entry-id="${CSS.escape(anchor.entryId)}"]`,
				)
			: null;

		if (
			savedState?.isFollowing !== false ||
			!anchor ||
			!(anchorElement instanceof HTMLElement)
		) {
			timelineEndRef.current?.scrollIntoView({ behavior: "auto" });
			isNearBottomRef.current = true;
		} else {
			const viewportTop = viewport.getBoundingClientRect().top;
			const anchorTop = anchorElement.getBoundingClientRect().top;
			viewport.scrollTop += anchorTop - viewportTop - anchor.offset;
		}

		lastBottomEntryRef.current = {
			roomId,
			id: savedState?.lastTimelineEntryId ?? newestEntryId,
		};
		initializedTimelineRoomRef.current = roomId;
		updateChatRoomUi(roomId, (state) => ({
			...state,
			lastTimelineEntryId: state.lastTimelineEntryId ?? newestEntryId,
		}));
	}, [roomId, timeline.length, newestEntryId]);

	// Persist current scroll anchor when switching rooms or unmounting
	useLayoutEffect(() => {
		return () => {
			const viewport = scrollViewportRef.current;
			if (!viewport || initializedTimelineRoomRef.current !== roomId) {
				return;
			}

			const viewportRect = viewport.getBoundingClientRect();
			const visibleEntry = Array.from(
				timelineContainerRef.current?.querySelectorAll<HTMLElement>(
					"[data-entry-id]",
				) ?? [],
			).find((element) => {
				const rect = element.getBoundingClientRect();
				return rect.bottom > viewportRect.top && rect.top < viewportRect.bottom;
			});
			const distanceFromBottom =
				viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
			const isFollowing = distanceFromBottom < 100;
			const timelineAnchor =
				visibleEntry && !isFollowing
					? {
							entryId: visibleEntry.dataset.entryId ?? "",
							offset:
								visibleEntry.getBoundingClientRect().top - viewportRect.top,
						}
					: null;

			updateChatRoomUi(roomId, (state) => ({
				...state,
				timelineAnchor,
				isFollowing,
			}));
		};
	}, [roomId]);

	// Automatically fetch older history if viewport is near the top or underfilled
	useLayoutEffect(() => {
		const viewport = scrollViewportRef.current;
		if (
			!viewport ||
			timeline.length === 0 ||
			isLoadingHistory ||
			!hasMoreHistory
		) {
			return;
		}

		const cursor = findOldestMessageCursor(timeline);
		const cursorKey = cursor
			? `${roomId}:${cursor.beforeId}`
			: `${roomId}:none`;
		if (lastAutoLoadCursorKeyRef.current === cursorKey) {
			return;
		}

		if (
			viewport.scrollTop <= 60 ||
			viewport.scrollHeight <= viewport.clientHeight + 48
		) {
			lastAutoLoadCursorKeyRef.current = cursorKey;
			handleLoadOlderHistory();
		}
	}, [
		handleLoadOlderHistory,
		hasMoreHistory,
		isLoadingHistory,
		roomId,
		timeline,
	]);

	// Follow new entries when near bottom/self, otherwise increment unread badge
	useEffect(() => {
		if (initializedTimelineRoomRef.current !== roomId) {
			return;
		}
		const prev = lastBottomEntryRef.current;
		const appendedAtBottom =
			prev.roomId === roomId &&
			newestEntryId !== null &&
			newestEntryId !== prev.id;

		lastBottomEntryRef.current = { roomId, id: newestEntryId };
		updateChatRoomUi(roomId, (state) => ({
			...state,
			lastTimelineEntryId: newestEntryId,
		}));

		if (!appendedAtBottom) {
			return;
		}
		if (isNearBottomRef.current || newestEntryIsSelf) {
			isNearBottomRef.current = true;
			updateChatRoomUi(roomId, (state) => ({
				...state,
				unreadCount: 0,
				isFollowing: true,
				timelineAnchor: null,
			}));
			timelineEndRef.current?.scrollIntoView({
				behavior: reduceMotion ? "auto" : "smooth",
			});
		} else if (newestEntryIsIncoming) {
			updateChatRoomUi(roomId, (state) => ({
				...state,
				unreadCount: state.unreadCount + 1,
			}));
		}
	}, [
		newestEntryId,
		newestEntryIsIncoming,
		newestEntryIsSelf,
		reduceMotion,
		roomId,
	]);

	const handleJumpToLatest = useCallback(() => {
		isNearBottomRef.current = true;
		updateChatRoomUi(roomId, (state) => ({
			...state,
			unreadCount: 0,
			isFollowing: true,
			timelineAnchor: null,
		}));
		timelineEndRef.current?.scrollIntoView({
			behavior: reduceMotion ? "auto" : "smooth",
		});
	}, [reduceMotion, roomId]);

	return {
		timelineEndRef,
		timelineContainerRef,
		scrollViewportRef,
		composerOverlayRef,
		highlightedEntryId,
		handleTimelineScroll,
		handleJumpToLatest,
	};
}
