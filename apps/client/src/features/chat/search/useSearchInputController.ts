import { useSelector } from "@tanstack/react-store";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";
import { setSearchPanelOpen, workspaceUiStore } from "@/app/workspace-ui-store";
import { useRoomMembers } from "@/features/rooms";
import { dateKeyToDate, dateToDateKey } from "@/lib/formatters";
import type { RoomMember } from "@/types/domain";
import {
	addFromFilter,
	addHasFilter,
	chatSearchStore,
	removeFromFilter,
	removeHasFilter,
	resetSearch,
	setDateFilter,
	setFiltersDialogOpen,
	setSearchQuery,
} from "../store/chat-search-store";
import { ROOT_FILTER_ROWS } from "./SearchDropdownViews";
import {
	DATE_FILTER_ORDER,
	type DateFilterKey,
	FILTER_KEY_LABELS,
	hasActiveSearchFilters,
	MEDIA_CONTENT_LABELS,
	MEDIA_CONTENT_ORDER,
	type MediaContentType,
	normalizeFilterKey,
	normalizeTr,
	type SearchFilterKey,
} from "./search-filters";

interface KeyboardActionItem {
	id: string;
	onSelect: () => void;
}

export function useSearchInputController(roomId: string) {
	const searchQuery = useSelector(chatSearchStore, (s) => s.searchQuery);
	const searchFilters = useSelector(chatSearchStore, (s) => s.searchFilters);
	const searchSecurityFilter = useSelector(
		chatSearchStore,
		(s) => s.searchSecurityFilter,
	);
	const isSearchPanelOpen = useSelector(
		workspaceUiStore,
		(s) => s.isSearchPanelOpen,
	);
	const members = useRoomMembers(roomId);

	const [isExpanded, setIsExpanded] = useState(false);
	const [isPopoverOpen, setIsPopoverOpen] = useState(false);
	const [pendingKey, setPendingKey] = useState<SearchFilterKey | null>(null);
	const [pendingValue, setPendingValue] = useState("");
	const [navState, setNavState] = useState<{
		signature: string;
		index: number;
	}>({ signature: "", index: -1 });

	const inputRef = useRef<HTMLInputElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const keyboardNavRef = useRef(false);
	const wasSearchPanelOpenRef = useRef(isSearchPanelOpen);

	const hasAnyContent =
		searchQuery.trim().length > 0 ||
		hasActiveSearchFilters(searchFilters) ||
		searchSecurityFilter !== "all" ||
		pendingKey !== null;

	const showExpanded = isExpanded || hasAnyContent || isSearchPanelOpen;

	useEffect(() => {
		if (wasSearchPanelOpenRef.current && !isSearchPanelOpen && !hasAnyContent) {
			setIsExpanded(false);
			setIsPopoverOpen(false);
		}
		wasSearchPanelOpenRef.current = isSearchPanelOpen;
	}, [isSearchPanelOpen, hasAnyContent]);

	const handleDismissOutside = useCallback(() => {
		setIsPopoverOpen(false);
		if (!hasAnyContent && !isSearchPanelOpen) {
			setIsExpanded(false);
		}
	}, [hasAnyContent, isSearchPanelOpen]);

	const normalizedPending = normalizeTr(pendingValue);
	const normalizedQuery = normalizeTr(searchQuery);

	const filteredMembers = useMemo<readonly RoomMember[]>(() => {
		if (
			pendingKey === null &&
			normalizedQuery.length > 0 &&
			("from".startsWith(normalizedQuery) ||
				"gönderen".startsWith(normalizedQuery) ||
				"gonderen".startsWith(normalizedQuery))
		) {
			return members;
		}
		const term =
			pendingKey === "from"
				? normalizedPending
				: pendingKey === null
					? normalizedQuery
					: "";
		if (!term) return members;
		return members.filter((member) => normalizeTr(member.name).includes(term));
	}, [members, normalizedPending, normalizedQuery, pendingKey]);

	const filteredMediaOptions = useMemo<MediaContentType[]>(() => {
		if (
			pendingKey === null &&
			normalizedQuery.length > 0 &&
			("has".startsWith(normalizedQuery) ||
				"içerir".startsWith(normalizedQuery) ||
				"icerir".startsWith(normalizedQuery))
		) {
			return [...MEDIA_CONTENT_ORDER];
		}
		const term =
			pendingKey === "has"
				? normalizedPending
				: pendingKey === null
					? normalizedQuery
					: "";
		if (!term) return [...MEDIA_CONTENT_ORDER];
		return MEDIA_CONTENT_ORDER.filter(
			(type) =>
				type.includes(term) ||
				normalizeTr(MEDIA_CONTENT_LABELS[type]).includes(term),
		);
	}, [normalizedPending, normalizedQuery, pendingKey]);

	const smartDateSuggestions = useMemo<DateFilterKey[]>(() => {
		if (pendingKey !== null || !normalizedQuery) return [];
		return DATE_FILTER_ORDER.filter(
			(key) =>
				key.includes(normalizedQuery) ||
				normalizeTr(FILTER_KEY_LABELS[key]).includes(normalizedQuery),
		);
	}, [normalizedQuery, pendingKey]);

	const isSmartAutocomplete =
		pendingKey === null && searchQuery.trim().length > 0;
	const isRootMenu = pendingKey === null && searchQuery.trim().length === 0;
	const isDateSubmenu =
		pendingKey === "before" ||
		pendingKey === "during" ||
		pendingKey === "after";

	function focusInput() {
		requestAnimationFrame(() => {
			inputRef.current?.focus({ preventScroll: true });
		});
	}

	function expand() {
		flushSync(() => {
			setIsExpanded(true);
			setIsPopoverOpen(true);
		});
		inputRef.current?.focus({ preventScroll: true });
	}

	function collapse(returnFocus: boolean) {
		flushSync(() => {
			setIsExpanded(false);
			setIsPopoverOpen(false);
			setPendingKey(null);
			setPendingValue("");
		});
		if (returnFocus) {
			buttonRef.current?.focus({ preventScroll: true });
		}
	}

	const popoverStateSignature = `${pendingKey ?? "root"}:${normalizedPending}:${normalizedQuery}`;

	function setActiveIndex(
		updater: number | ((current: number) => number),
		targetSignature = popoverStateSignature,
	) {
		setNavState((prev) => {
			const base =
				prev.signature === targetSignature
					? prev.index
					: isRootMenu || isDateSubmenu
						? -1
						: keyboardActions.length > 0
							? 0
							: -1;
			const nextIndex = typeof updater === "function" ? updater(base) : updater;
			return { signature: targetSignature, index: nextIndex };
		});
	}

	function enterFilterKey(key: SearchFilterKey, initialVal = "") {
		const nextSignature = `${key}:${normalizeTr(initialVal)}:${normalizedQuery}`;
		setPendingKey(key);
		setPendingValue(initialVal);
		setIsPopoverOpen(true);
		setActiveIndex(key === "from" || key === "has" ? 0 : -1, nextSignature);
		focusInput();
	}

	function selectMember(member: RoomMember) {
		addFromFilter(member.name);
		if (pendingKey === null) {
			setSearchQuery("");
		}
		setPendingKey(null);
		setPendingValue("");
		setIsPopoverOpen(true);
		setActiveIndex(-1, "root::");
		focusInput();
	}

	function selectMedia(type: MediaContentType) {
		addHasFilter(type);
		if (pendingKey === null) {
			setSearchQuery("");
		}
		setPendingKey(null);
		setPendingValue("");
		setIsPopoverOpen(true);
		setActiveIndex(-1, "root::");
		focusInput();
	}

	function selectDate(key: DateFilterKey, dateKey: string) {
		setDateFilter(key, dateKey);
		setPendingKey(null);
		setPendingValue("");
		setIsPopoverOpen(true);
		setActiveIndex(-1, "root::");
		focusInput();
	}

	function submitSearch() {
		setIsPopoverOpen(false);
		setSearchPanelOpen(true);
	}

	function openDrawerFromPopover() {
		setIsPopoverOpen(false);
		setPendingKey(null);
		setPendingValue("");
		setFiltersDialogOpen(true);
	}

	function handleBackFromSubmenu() {
		setPendingKey(null);
		setPendingValue("");
		focusInput();
	}

	function handleSelectSmartDate(dateKey: DateFilterKey) {
		setSearchQuery("");
		enterFilterKey(dateKey);
	}

	// Build flat ordered action list so ArrowUp/ArrowDown/Enter/Tab stay consistent across modes
	const keyboardActions: KeyboardActionItem[] = (() => {
		if (isRootMenu) {
			return [
				...ROOT_FILTER_ROWS.map((row) => ({
					id: `root-${row.key}`,
					onSelect: () => enterFilterKey(row.key),
				})),
				{
					id: "root-more",
					onSelect: openDrawerFromPopover,
				},
			];
		}

		if (isSmartAutocomplete) {
			const items: KeyboardActionItem[] = [
				{
					id: "smart-search",
					onSelect: submitSearch,
				},
				{
					id: "smart-more",
					onSelect: openDrawerFromPopover,
				},
			];
			for (const member of filteredMembers.slice(0, 4)) {
				items.push({
					id: `smart-from-${member.clientId}`,
					onSelect: () => selectMember(member),
				});
			}
			for (const type of filteredMediaOptions) {
				items.push({
					id: `smart-has-${type}`,
					onSelect: () => selectMedia(type),
				});
			}
			for (const dateKey of smartDateSuggestions) {
				items.push({
					id: `smart-date-${dateKey}`,
					onSelect: () => handleSelectSmartDate(dateKey),
				});
			}
			return items;
		}

		if (pendingKey === "from") {
			return filteredMembers.map((member) => ({
				id: `from-${member.clientId}`,
				onSelect: () => selectMember(member),
			}));
		}

		if (pendingKey === "has") {
			return filteredMediaOptions.map((type) => ({
				id: `has-${type}`,
				onSelect: () => selectMedia(type),
			}));
		}

		return [];
	})();

	const defaultActiveIndex =
		isRootMenu || isDateSubmenu ? -1 : keyboardActions.length > 0 ? 0 : -1;
	const activeIndex =
		navState.signature === popoverStateSignature
			? navState.index
			: defaultActiveIndex;

	function handleInputChange(nextValue: string) {
		if (pendingKey !== null) {
			setPendingValue(nextValue);
			setIsPopoverOpen(true);
			return;
		}

		// Transition typed "<key>:" directly into an inline pending pill
		const colonPrefixMatch = /(?:^|\s)([^\s:]+):$/u.exec(nextValue);
		if (colonPrefixMatch) {
			const candidateKey = normalizeFilterKey(colonPrefixMatch[1] ?? "");
			if (candidateKey) {
				const prefixEnd =
					colonPrefixMatch.index +
					(colonPrefixMatch[0].startsWith(" ") ? 1 : 0);
				const remainingQuery = nextValue.slice(0, prefixEnd).trimEnd();
				setSearchQuery(remainingQuery);
				enterFilterKey(candidateKey);
				return;
			}
		}

		setSearchQuery(nextValue);
		setIsPopoverOpen(true);
	}

	function removeLastChip() {
		if (searchFilters.after) {
			setDateFilter("after", "");
			return;
		}
		if (searchFilters.during) {
			setDateFilter("during", "");
			return;
		}
		if (searchFilters.before) {
			setDateFilter("before", "");
			return;
		}
		const lastHas = searchFilters.has.at(-1);
		if (lastHas) {
			removeHasFilter(lastHas);
			return;
		}
		const lastFrom = searchFilters.from.at(-1);
		if (lastFrom) {
			removeFromFilter(lastFrom);
		}
	}

	function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Escape") {
			event.preventDefault();
			if (isPopoverOpen) {
				setIsPopoverOpen(false);
				return;
			}
			if (pendingKey) {
				setPendingKey(null);
				setPendingValue("");
				return;
			}
			if (!hasAnyContent && !isSearchPanelOpen) {
				collapse(true);
			}
			return;
		}

		if (event.key === "Backspace") {
			const inputValue = pendingKey ? pendingValue : searchQuery;
			const caretAtStart =
				event.currentTarget.selectionStart === 0 &&
				event.currentTarget.selectionEnd === 0;
			if (inputValue.length === 0 || caretAtStart) {
				if (pendingKey) {
					event.preventDefault();
					setPendingKey(null);
					setPendingValue("");
					setIsPopoverOpen(true);
					return;
				}
				if (hasActiveSearchFilters(searchFilters) && inputValue.length === 0) {
					event.preventDefault();
					removeLastChip();
					return;
				}
			}
		}

		if (event.key === "ArrowDown") {
			if (keyboardActions.length === 0) return;
			event.preventDefault();
			keyboardNavRef.current = true;
			setIsPopoverOpen(true);
			setActiveIndex((prev) =>
				prev < 0 ? 0 : (prev + 1) % keyboardActions.length,
			);
			return;
		}

		if (event.key === "ArrowUp") {
			if (keyboardActions.length === 0) return;
			event.preventDefault();
			keyboardNavRef.current = true;
			setIsPopoverOpen(true);
			setActiveIndex((prev) =>
				prev <= 0 ? keyboardActions.length - 1 : prev - 1,
			);
			return;
		}

		if (event.key === "Tab" && isPopoverOpen && keyboardActions.length > 0) {
			const targetIndex = Math.max(activeIndex, 0);
			const item = keyboardActions[targetIndex];
			if (item) {
				event.preventDefault();
				item.onSelect();
			}
			return;
		}

		if (event.key === "Enter") {
			event.preventDefault();
			if (isDateSubmenu && pendingKey) {
				const parsedDate = dateKeyToDate(pendingValue.trim());
				if (parsedDate) {
					selectDate(pendingKey, dateToDateKey(parsedDate));
				}
				return;
			}
			if (
				isPopoverOpen &&
				activeIndex >= 0 &&
				keyboardActions[activeIndex] !== undefined
			) {
				keyboardActions[activeIndex]?.onSelect();
				return;
			}
			submitSearch();
		}
	}

	function handleClearOrClose() {
		if (hasAnyContent || isSearchPanelOpen) {
			resetSearch();
		}
		collapse(true);
	}

	function handleOptionPointerMove(optionId: string, isActive: boolean) {
		if (isActive) return;
		keyboardNavRef.current = false;
		const idx = keyboardActions.findIndex((item) => item.id === optionId);
		if (idx >= 0) {
			setActiveIndex(idx);
		}
	}

	const inputValue = pendingKey ? pendingValue : searchQuery;
	const inputPlaceholder =
		pendingKey === "from"
			? "Kullanıcı ara..."
			: pendingKey === "has"
				? "Tür seçin..."
				: isDateSubmenu
					? "YYYY-AA-GG"
					: hasActiveSearchFilters(searchFilters)
						? "Filtre veya kelime ekleyin..."
						: "Mesajlarda ara...";

	const activeOptionId =
		activeIndex >= 0 ? keyboardActions[activeIndex]?.id : undefined;
	const viewKey = isRootMenu
		? "root"
		: isSmartAutocomplete
			? "smart"
			: (pendingKey ?? "root");
	const popoverOpen = showExpanded && isPopoverOpen;
	const listboxId = `chat-search-${viewKey}-listbox`;
	const announcement = !popoverOpen
		? ""
		: isRootMenu
			? `${ROOT_FILTER_ROWS.length + 1} filtre seçeneği`
			: keyboardActions.length > 0
				? `${keyboardActions.length} öneri`
				: "Eşleşen öneri yok";

	return {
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
	};
}
