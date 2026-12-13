import { Search, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, useRef } from "react";
import { motionTokens } from "@/components/arc/motion-tokens";
import { useDismissibleLayer } from "@/hooks";
import { cn } from "@/lib/utils";
import {
	removeFromFilter,
	removeHasFilter,
	setDateFilter,
} from "../store/chat-search-store";
import {
	ExpandingSearchDropdown,
	SEARCH_ENTER_EASE,
	SEARCH_STANDARD_EASE,
} from "./ExpandingSearchDropdown";
import { SearchFilterChipList } from "./SearchFilterChipList";
import { FILTER_KEY_LABELS } from "./search-filters";
import { useSearchBarMotion } from "./useSearchBarMotion";
import { useSearchInputController } from "./useSearchInputController";

export interface ExpandingSearchBarProps {
	roomId: string;
}

export const ExpandingSearchBar = memo(function ExpandingSearchBar({
	roomId,
}: ExpandingSearchBarProps) {
	const reduced = useReducedMotion() ?? false;
	const containerRef = useRef<HTMLDivElement>(null);

	const {
		searchQuery,
		searchFilters,
		isSearchPanelOpen,
		isPopoverOpen,
		setIsPopoverOpen,
		pendingKey,
		pendingValue,
		hasAnyContent,
		showExpanded,
		popoverOpen,
		isRootMenu,
		isSmartAutocomplete,
		isDateSubmenu,
		filteredMembers,
		filteredMediaOptions,
		smartDateSuggestions,
		activeOptionId,
		viewKey,
		listboxId,
		announcement,
		inputValue,
		inputPlaceholder,
		inputRef,
		buttonRef,
		keyboardNavRef,
		expand,
		handleDismissOutside,
		handleInputChange,
		handleKeyDown,
		handleClearOrClose,
		handleOptionPointerMove,
		enterFilterKey,
		selectMember,
		selectMedia,
		selectDate,
		submitSearch,
		openDrawerFromPopover,
		handleBackFromSubmenu,
		handleSelectSmartDate,
	} = useSearchInputController(roomId);

	const { widths, shellWidth, highlightTravel, highlightFade } =
		useSearchBarMotion({
			containerRef,
			showExpanded,
			popoverOpen,
			activeOptionId,
			viewKey,
			reduced,
			keyboardNavRef,
		});

	useDismissibleLayer({
		open: showExpanded || isPopoverOpen,
		onClose: handleDismissOutside,
		refs: [containerRef],
		closeOnEscape: false,
	});

	const activeHighlightSpan = (
		<motion.span
			style={{ y: highlightTravel, opacity: highlightFade }}
			aria-hidden="true"
			className="pointer-events-none absolute inset-0 rounded-[calc(var(--radius-control)-2px)] bg-surface-4"
		/>
	);
	const clearHidden = reduced
		? { opacity: 0 }
		: {
				opacity: 0,
				scale: 0.7,
				filter: `blur(${motionTokens.blur.subtle}px)`,
			};

	return (
		<div ref={containerRef} className="relative flex items-center justify-end">
			<motion.div
				style={{ width: shellWidth }}
				className={cn(
					"relative flex h-8 items-center overflow-hidden rounded-[calc(var(--radius-control)-2px)] border transition-colors",
					!showExpanded
						? "border-border bg-surface-1 text-foreground hover:bg-surface-4"
						: isPopoverOpen
							? "border-border-strong bg-surface-2 ring-1 ring-primary/30"
							: "border-border bg-surface-2 focus-within:border-border-strong",
				)}
			>
				<button
					ref={buttonRef}
					type="button"
					hidden={showExpanded}
					onClick={expand}
					aria-label="Mesajlarda ara"
					title="Mesajlarda ara"
					className="absolute inset-0 z-10 cursor-pointer rounded-[inherit]"
				/>

				<span className="flex h-full w-[30px] shrink-0 items-center justify-center">
					<Search
						className={cn(
							"h-4 w-4 transition-colors",
							showExpanded ? "text-muted-foreground" : "text-foreground",
						)}
						aria-hidden="true"
					/>
				</span>

				<motion.div
					inert={!showExpanded}
					initial={false}
					animate={{ opacity: showExpanded ? 1 : 0 }}
					transition={
						showExpanded
							? {
									duration: reduced ? 0.15 : 0.2,
									ease: SEARCH_ENTER_EASE,
									delay: reduced ? 0 : 0.08,
								}
							: {
									duration: reduced ? 0.1 : 0.08,
									ease: SEARCH_STANDARD_EASE,
								}
					}
					className="flex min-w-0 flex-1 items-center gap-1 pr-1"
				>
					<div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
						<SearchFilterChipList
							filters={searchFilters}
							compact
							onRemoveFrom={removeFromFilter}
							onRemoveHas={removeHasFilter}
							onClearDate={(key) => setDateFilter(key, "")}
						/>

						{pendingKey ? (
							<span className="inline-flex shrink-0 items-center rounded-[calc(var(--radius-control)-4px)] bg-surface-4 px-1.5 py-0.5 text-[13px] font-medium leading-none text-foreground">
								{FILTER_KEY_LABELS[pendingKey]}:
							</span>
						) : null}

						<input
							ref={inputRef}
							type="text"
							role="combobox"
							value={inputValue}
							onFocus={() => setIsPopoverOpen(true)}
							onChange={(event) => handleInputChange(event.target.value)}
							onKeyDown={handleKeyDown}
							placeholder={inputPlaceholder}
							aria-label="Mesajlarda ara"
							aria-expanded={popoverOpen}
							aria-controls={
								popoverOpen && !isDateSubmenu ? listboxId : undefined
							}
							aria-autocomplete="list"
							aria-activedescendant={
								popoverOpen && activeOptionId ? activeOptionId : undefined
							}
							className="h-6 min-w-24 flex-1 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
						/>
					</div>

					<AnimatePresence initial={false}>
						{showExpanded ? (
							<motion.button
								key="clear"
								type="button"
								onMouseDown={(event) => event.preventDefault()}
								onClick={handleClearOrClose}
								aria-label={
									hasAnyContent || isSearchPanelOpen
										? "Aramayı temizle"
										: "Aramayı kapat"
								}
								initial={clearHidden}
								animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
								exit={{
									...clearHidden,
									transition: {
										duration: reduced ? 0.1 : motionTokens.duration.instant,
										ease: SEARCH_STANDARD_EASE,
									},
								}}
								transition={
									reduced
										? { duration: motionTokens.duration.fast }
										: {
												...motionTokens.spring.snappy,
												opacity: { duration: motionTokens.duration.fast },
												filter: { duration: motionTokens.duration.fast },
											}
								}
								className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-3 hover:text-foreground"
							>
								<X className="h-3.5 w-3.5" aria-hidden="true" />
							</motion.button>
						) : null}
					</AnimatePresence>
				</motion.div>
			</motion.div>

			<AnimatePresence>
				{popoverOpen ? (
					<ExpandingSearchDropdown
						shellWidth={shellWidth}
						expandedWidth={widths.expandedWidth}
						popoverWidth={widths.popoverWidth}
						reduced={reduced}
						viewKey={viewKey}
						listboxId={listboxId}
						isRootMenu={isRootMenu}
						isSmartAutocomplete={isSmartAutocomplete}
						isDateSubmenu={isDateSubmenu}
						pendingKey={pendingKey}
						pendingValue={pendingValue}
						searchQuery={searchQuery}
						searchFilters={searchFilters}
						filteredMembers={filteredMembers}
						filteredMediaOptions={filteredMediaOptions}
						smartDateSuggestions={smartDateSuggestions}
						activeOptionId={activeOptionId}
						activeHighlightSpan={activeHighlightSpan}
						onOptionPointerMove={handleOptionPointerMove}
						onEnterFilterKey={enterFilterKey}
						onOpenDrawer={openDrawerFromPopover}
						onSubmitSearch={submitSearch}
						onSelectMember={selectMember}
						onSelectMedia={selectMedia}
						onSelectSmartDate={handleSelectSmartDate}
						onSelectDate={selectDate}
						onBackFromSubmenu={handleBackFromSubmenu}
					/>
				) : null}
			</AnimatePresence>

			<span className="sr-only" role="status" aria-live="polite">
				{announcement}
			</span>
		</div>
	);
});
