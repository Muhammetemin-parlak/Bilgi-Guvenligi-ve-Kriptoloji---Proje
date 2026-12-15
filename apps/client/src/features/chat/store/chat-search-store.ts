import { Store } from "@tanstack/react-store";
import { setSearchPanelOpen } from "@/app/workspace-ui-store";
import { normalizeTr } from "@/lib/formatters";
import {
	cloneSearchFilters,
	createEmptySearchFilters,
	type DateFilterKey,
	type MediaContentType,
	type SearchFilters,
} from "../search/search-filters.ts";

export type SecurityFilter = "all" | "secure" | "insecure";
export type SearchSortOrder = "newest" | "relevant";

export interface ChatSearchState {
	isFiltersDialogOpen: boolean;
	searchQuery: string;
	searchFilters: SearchFilters;
	searchSecurityFilter: SecurityFilter;
	searchSortOrder: SearchSortOrder;
}

export const chatSearchStore = new Store<ChatSearchState>({
	isFiltersDialogOpen: false,
	searchQuery: "",
	searchFilters: createEmptySearchFilters(),
	searchSecurityFilter: "all",
	searchSortOrder: "newest",
});

export function setFiltersDialogOpen(isFiltersDialogOpen: boolean): void {
	chatSearchStore.setState((prev) =>
		prev.isFiltersDialogOpen === isFiltersDialogOpen
			? prev
			: { ...prev, isFiltersDialogOpen },
	);
}

export function setSearchQuery(searchQuery: string): void {
	chatSearchStore.setState((prev) =>
		prev.searchQuery === searchQuery ? prev : { ...prev, searchQuery },
	);
}

export function replaceSearchFilters(filters: SearchFilters): void {
	chatSearchStore.setState((prev) => ({
		...prev,
		searchFilters: cloneSearchFilters(filters),
	}));
}

export function addFromFilter(name: string): void {
	const trimmed = name.trim();
	if (!trimmed) {
		return;
	}
	const lower = normalizeTr(trimmed);
	chatSearchStore.setState((prev) => {
		const exists = prev.searchFilters.from.some(
			(item) => normalizeTr(item) === lower,
		);
		if (exists) {
			return prev;
		}
		return {
			...prev,
			searchFilters: {
				...prev.searchFilters,
				from: [...prev.searchFilters.from, trimmed],
			},
		};
	});
}

export function removeFromFilter(name: string): void {
	const lower = normalizeTr(name);
	chatSearchStore.setState((prev) => ({
		...prev,
		searchFilters: {
			...prev.searchFilters,
			from: prev.searchFilters.from.filter(
				(item) => normalizeTr(item) !== lower,
			),
		},
	}));
}

export function addHasFilter(media: MediaContentType): void {
	chatSearchStore.setState((prev) => {
		if (prev.searchFilters.has.includes(media)) {
			return prev;
		}
		return {
			...prev,
			searchFilters: {
				...prev.searchFilters,
				has: [...prev.searchFilters.has, media],
			},
		};
	});
}

export function removeHasFilter(media: MediaContentType): void {
	chatSearchStore.setState((prev) => ({
		...prev,
		searchFilters: {
			...prev.searchFilters,
			has: prev.searchFilters.has.filter((item) => item !== media),
		},
	}));
}

export function setDateFilter(key: DateFilterKey, value: string): void {
	chatSearchStore.setState((prev) => ({
		...prev,
		searchFilters: {
			...prev.searchFilters,
			[key]: value,
		},
	}));
}

export function clearSearchFilters(): void {
	chatSearchStore.setState((prev) => ({
		...prev,
		searchFilters: createEmptySearchFilters(),
		searchSecurityFilter: "all",
	}));
}

export function setSearchSecurityFilter(
	searchSecurityFilter: SecurityFilter,
): void {
	chatSearchStore.setState((prev) =>
		prev.searchSecurityFilter === searchSecurityFilter
			? prev
			: { ...prev, searchSecurityFilter },
	);
}

export function setSearchSortOrder(searchSortOrder: SearchSortOrder): void {
	chatSearchStore.setState((prev) =>
		prev.searchSortOrder === searchSortOrder
			? prev
			: { ...prev, searchSortOrder },
	);
}

export function resetSearch(): void {
	setSearchPanelOpen(false);
	chatSearchStore.setState(() => ({
		isFiltersDialogOpen: false,
		searchQuery: "",
		searchFilters: createEmptySearchFilters(),
		searchSecurityFilter: "all",
		searchSortOrder: "newest",
	}));
}
