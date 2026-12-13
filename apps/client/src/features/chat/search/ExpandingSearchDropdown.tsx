import {
	AnimatePresence,
	animate,
	type MotionValue,
	motion,
	useMotionValue,
	useTransform,
} from "motion/react";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { motionTokens } from "@/components/arc/motion-tokens";
import { useResizeObserver } from "@/hooks";
import type { RoomMember } from "@/types/domain";
import { SearchDatePicker } from "./SearchDatePicker";
import {
	FromSubmenuView,
	HasSubmenuView,
	RootFilterMenuView,
	SmartAutocompleteView,
} from "./SearchDropdownViews";
import {
	DATE_FILTER_LABELS,
	type DateFilterKey,
	type MediaContentType,
	type SearchFilterKey,
	type SearchFilters,
} from "./search-filters";

export const SEARCH_COLLAPSED_WIDTH = 32;

export const SEARCH_ENTER_EASE = [...motionTokens.ease.enter] as [
	number,
	number,
	number,
	number,
];

export const SEARCH_STANDARD_EASE = [...motionTokens.ease.standard] as [
	number,
	number,
	number,
	number,
];

interface AnimatedPopoverPanelProps {
	shellWidth: MotionValue<number>;
	expandedWidth: number;
	popoverWidth: number;
	reduced: boolean;
	children: ReactNode;
}

/** Unfolds out of the morphing search bar and springs its height as views change. */
function AnimatedPopoverPanel({
	shellWidth,
	expandedWidth,
	popoverWidth,
	reduced,
	children,
}: AnimatedPopoverPanelProps) {
	const panelRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);
	const height = useMotionValue(0);
	const panelWidth = useTransform(
		shellWidth,
		[
			SEARCH_COLLAPSED_WIDTH,
			Math.max(SEARCH_COLLAPSED_WIDTH + 1, expandedWidth),
		],
		[SEARCH_COLLAPSED_WIDTH, popoverWidth],
	);

	const heightControlsRef = useRef<ReturnType<typeof animate> | null>(null);

	const syncHeight = useCallback(
		(body: HTMLDivElement) => {
			const panel = panelRef.current;
			if (!panel) return;
			const next =
				body.offsetHeight + (panel.offsetHeight - panel.clientHeight);
			heightControlsRef.current?.stop();
			if (reduced) {
				height.jump(next);
			} else {
				heightControlsRef.current = animate(
					height,
					next,
					motionTokens.spring.smooth,
				);
			}
		},
		[height, reduced],
	);

	useResizeObserver(bodyRef, syncHeight, {
		layout: true,
		fireImmediately: true,
	});

	useEffect(() => {
		return () => {
			heightControlsRef.current?.stop();
		};
	}, []);

	return (
		<motion.div
			ref={panelRef}
			style={{
				width: reduced ? popoverWidth : panelWidth,
				height: reduced ? "auto" : height,
			}}
			initial={{ opacity: 0 }}
			animate={{
				opacity: 1,
				transition: {
					duration: reduced ? 0.15 : motionTokens.duration.fast,
					ease: SEARCH_ENTER_EASE,
				},
			}}
			exit={{
				opacity: 0,
				transition: {
					duration: reduced ? 0.1 : motionTokens.duration.instant,
					ease: SEARCH_STANDARD_EASE,
				},
			}}
			className="absolute right-0 top-full z-50 mt-1.5 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface-1/95 shadow-2xl backdrop-blur-xl"
		>
			<div
				ref={bodyRef}
				style={{ width: Math.max(200, popoverWidth - 2) }}
				className="p-2"
			>
				{children}
			</div>
		</motion.div>
	);
}

export interface ExpandingSearchDropdownProps {
	shellWidth: MotionValue<number>;
	expandedWidth: number;
	popoverWidth: number;
	reduced: boolean;
	viewKey: string;
	listboxId: string;
	isRootMenu: boolean;
	isSmartAutocomplete: boolean;
	isDateSubmenu: boolean;
	pendingKey: SearchFilterKey | null;
	pendingValue: string;
	searchQuery: string;
	searchFilters: SearchFilters;
	filteredMembers: readonly RoomMember[];
	filteredMediaOptions: readonly MediaContentType[];
	smartDateSuggestions: readonly DateFilterKey[];
	activeOptionId: string | undefined;
	activeHighlightSpan: ReactNode;
	onOptionPointerMove: (optionId: string, isActive: boolean) => void;
	onEnterFilterKey: (key: SearchFilterKey) => void;
	onOpenDrawer: () => void;
	onSubmitSearch: () => void;
	onSelectMember: (member: RoomMember) => void;
	onSelectMedia: (type: MediaContentType) => void;
	onSelectSmartDate: (dateKey: DateFilterKey) => void;
	onSelectDate: (key: DateFilterKey, dateKey: string) => void;
	onBackFromSubmenu: () => void;
}

export function ExpandingSearchDropdown({
	shellWidth,
	expandedWidth,
	popoverWidth,
	reduced,
	viewKey,
	listboxId,
	isRootMenu,
	isSmartAutocomplete,
	isDateSubmenu,
	pendingKey,
	pendingValue,
	searchQuery,
	searchFilters,
	filteredMembers,
	filteredMediaOptions,
	smartDateSuggestions,
	activeOptionId,
	activeHighlightSpan,
	onOptionPointerMove,
	onEnterFilterKey,
	onOpenDrawer,
	onSubmitSearch,
	onSelectMember,
	onSelectMedia,
	onSelectSmartDate,
	onSelectDate,
	onBackFromSubmenu,
}: ExpandingSearchDropdownProps) {
	return (
		<AnimatedPopoverPanel
			key="popover-panel"
			shellWidth={shellWidth}
			expandedWidth={expandedWidth}
			popoverWidth={popoverWidth}
			reduced={reduced}
		>
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.div
					key={viewKey}
					data-search-view={viewKey}
					initial={
						reduced
							? { opacity: 0 }
							: {
									opacity: 0,
									filter: `blur(${motionTokens.blur.subtle}px)`,
								}
					}
					animate={{ opacity: 1, filter: "blur(0px)" }}
					exit={{
						opacity: 0,
						transition: {
							duration: motionTokens.duration.instant,
							ease: SEARCH_STANDARD_EASE,
						},
					}}
					transition={{
						duration: reduced ? 0.15 : motionTokens.duration.fast,
						ease: SEARCH_ENTER_EASE,
					}}
				>
					{isRootMenu ? (
						<RootFilterMenuView
							listboxId={listboxId}
							activeOptionId={activeOptionId}
							activeHighlightSpan={activeHighlightSpan}
							onOptionPointerMove={onOptionPointerMove}
							onEnterFilterKey={onEnterFilterKey}
							onOpenDrawer={onOpenDrawer}
						/>
					) : null}

					{isSmartAutocomplete ? (
						<SmartAutocompleteView
							listboxId={listboxId}
							searchQuery={searchQuery}
							filteredMembers={filteredMembers}
							filteredMediaOptions={filteredMediaOptions}
							smartDateSuggestions={smartDateSuggestions}
							activeOptionId={activeOptionId}
							activeHighlightSpan={activeHighlightSpan}
							onOptionPointerMove={onOptionPointerMove}
							onSubmitSearch={onSubmitSearch}
							onOpenDrawer={onOpenDrawer}
							onSelectMember={onSelectMember}
							onSelectMedia={onSelectMedia}
							onSelectSmartDate={onSelectSmartDate}
						/>
					) : null}

					{pendingKey === "from" ? (
						<FromSubmenuView
							listboxId={listboxId}
							searchFilters={searchFilters}
							filteredMembers={filteredMembers}
							activeOptionId={activeOptionId}
							activeHighlightSpan={activeHighlightSpan}
							onOptionPointerMove={onOptionPointerMove}
							onSelectMember={onSelectMember}
							onBackFromSubmenu={onBackFromSubmenu}
						/>
					) : null}

					{pendingKey === "has" ? (
						<HasSubmenuView
							listboxId={listboxId}
							searchFilters={searchFilters}
							filteredMediaOptions={filteredMediaOptions}
							activeOptionId={activeOptionId}
							activeHighlightSpan={activeHighlightSpan}
							onOptionPointerMove={onOptionPointerMove}
							onSelectMedia={onSelectMedia}
							onBackFromSubmenu={onBackFromSubmenu}
						/>
					) : null}

					{isDateSubmenu &&
					(pendingKey === "before" ||
						pendingKey === "during" ||
						pendingKey === "after") ? (
						<SearchDatePicker
							value={pendingValue || searchFilters[pendingKey]}
							title={DATE_FILTER_LABELS[pendingKey]}
							onBack={onBackFromSubmenu}
							onSelect={(dateKey) => onSelectDate(pendingKey, dateKey)}
						/>
					) : null}
				</motion.div>
			</AnimatePresence>
		</AnimatedPopoverPanel>
	);
}
