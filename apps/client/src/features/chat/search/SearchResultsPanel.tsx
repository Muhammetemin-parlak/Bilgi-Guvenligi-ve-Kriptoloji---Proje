import { useSelector } from "@tanstack/react-store";
import {
	ChevronLeft,
	ChevronRight,
	FileText,
	Search,
	ShieldAlert,
	ShieldCheck,
	SlidersHorizontal,
} from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { SidePanelHeader } from "@/components/SidePanelHeader";
import {
	Avatar,
	Badge,
	Button,
	EmptyState,
	ScrollArea,
	type Segment,
	SegmentedControl,
} from "@/components/ui";
import { useResettableState } from "@/hooks";
import { formatFileSize, formatTime } from "@/lib/formatters";
import { useRoomMessages, useRoomTransfers } from "../hooks/useRoomChatData";
import {
	chatSearchStore,
	clearSearchFilters,
	removeFromFilter,
	removeHasFilter,
	resetSearch,
	type SearchSortOrder,
	setDateFilter,
	setFiltersDialogOpen,
	setSearchQuery,
	setSearchSecurityFilter,
	setSearchSortOrder,
} from "../store/chat-search-store";
import { jumpToTimelineEntry } from "../store/chat-store";
import { SearchFilterChipList } from "./SearchFilterChipList";
import {
	compileSearchQuery,
	hasActiveSearchFilters,
	matchesCompiledSearch,
	type SearchTimelineEntry,
	scoreCompiledRelevance,
} from "./search-filters";

const PAGE_SIZE = 8;

const SORT_OPTIONS: Segment[] = [
	{ value: "newest", label: "Yeni" },
	{ value: "relevant", label: "İlgili" },
];

function highlightMatches(text: string, needle: string): ReactNode {
	const trimmed = needle.trim();
	if (!trimmed) {
		return text;
	}
	const words = trimmed
		.split(/\s+/)
		.filter(Boolean)
		.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	if (words.length === 0) {
		return text;
	}
	const regex = new RegExp(`(${words.join("|")})`, "gi");
	const parts = text.split(regex);
	let offset = 0;
	return parts.map((part) => {
		const partKey = `${offset}-${part}`;
		offset += part.length;
		const isMatch = words.some(
			(w) => part.toLocaleLowerCase("tr-TR") === w.toLocaleLowerCase("tr-TR"),
		);
		if (isMatch) {
			return (
				<mark
					key={partKey}
					className="rounded bg-warning/35 px-0.5 text-foreground"
				>
					{part}
				</mark>
			);
		}
		return part;
	});
}

export interface SearchResultsPanelProps {
	roomId: string;
	className?: string;
}

export function SearchResultsPanel({
	roomId,
	className,
}: SearchResultsPanelProps) {
	const messages = useRoomMessages(roomId);
	const transfers = useRoomTransfers(roomId);
	const searchQuery = useSelector(
		chatSearchStore,
		(state) => state.searchQuery,
	);
	const searchFilters = useSelector(
		chatSearchStore,
		(state) => state.searchFilters,
	);
	const searchSecurityFilter = useSelector(
		chatSearchStore,
		(state) => state.searchSecurityFilter,
	);
	const searchSortOrder = useSelector(
		chatSearchStore,
		(state) => state.searchSortOrder,
	);

	const querySignature = [
		roomId,
		searchQuery,
		searchFilters.from.join(","),
		searchFilters.has.join(","),
		searchFilters.before,
		searchFilters.during,
		searchFilters.after,
		searchSecurityFilter,
		searchSortOrder,
	].join("|");

	const [currentPage, setPage] = useResettableState(querySignature, 1);

	const compiled = useMemo(
		() => compileSearchQuery(searchQuery, searchFilters, searchSecurityFilter),
		[searchQuery, searchFilters, searchSecurityFilter],
	);

	const sortedResults = useMemo(() => {
		const entries: SearchTimelineEntry[] = [
			...messages.map((item) => ({
				kind: "message" as const,
				id: item.id,
				timestamp: item.timestamp,
				item,
			})),
			...transfers.map((item) => ({
				kind: "transfer" as const,
				id: item.transferId,
				timestamp: item.timestamp,
				item,
			})),
		];

		const filtered = entries.filter((entry) =>
			matchesCompiledSearch(entry, compiled),
		);

		if (searchSortOrder === "relevant") {
			return filtered
				.map((entry) => ({
					entry,
					score: scoreCompiledRelevance(entry, compiled),
				}))
				.sort((a, b) => {
					const diff = b.score - a.score;
					return diff !== 0 ? diff : b.entry.timestamp - a.entry.timestamp;
				})
				.map((scored) => scored.entry);
		}

		return filtered.sort((a, b) => b.timestamp - a.timestamp);
	}, [messages, transfers, compiled, searchSortOrder]);

	const totalPages = Math.max(1, Math.ceil(sortedResults.length / PAGE_SIZE));
	const safePage = Math.min(currentPage, totalPages);
	const pagedResults = sortedResults.slice(
		(safePage - 1) * PAGE_SIZE,
		safePage * PAGE_SIZE,
	);

	const hasAnyFilterBadge =
		hasActiveSearchFilters(searchFilters) || searchSecurityFilter !== "all";

	function clearAllFilters() {
		setSearchQuery("");
		clearSearchFilters();
	}

	return (
		<aside
			className={`flex h-full w-full flex-col bg-surface-1 ${className ?? ""}`}
		>
			<SidePanelHeader
				icon={<Search className="h-4 w-4 shrink-0 text-muted-foreground" />}
				title={`${sortedResults.length} Sonuç`}
				onClose={() => resetSearch()}
				closeLabel="Aramayı kapat"
				className="px-3"
				actions={
					<Button
						type="button"
						variant={hasAnyFilterBadge ? "primary" : "secondary"}
						size="sm"
						onClick={() => setFiltersDialogOpen(true)}
						aria-label="Arama filtrelerini aç"
						title="Filtreler"
						className="h-8 w-8 px-0"
					>
						<SlidersHorizontal className="h-4 w-4" />
					</Button>
				}
			/>

			<div className="shrink-0 space-y-2 border-b border-border bg-surface-2/30 px-3 py-2">
				<SegmentedControl
					fullWidth
					options={SORT_OPTIONS}
					value={searchSortOrder}
					onValueChange={(value) => {
						setPage(1);
						setSearchSortOrder(value as SearchSortOrder);
					}}
					label="Sıralama"
				/>

				{hasAnyFilterBadge ? (
					<div className="flex flex-wrap items-center gap-1.5">
						<SearchFilterChipList
							filters={searchFilters}
							formatDates
							keyPrefix="panel-"
							securityFilter={searchSecurityFilter}
							onRemoveFrom={removeFromFilter}
							onRemoveHas={removeHasFilter}
							onClearDate={(key) => setDateFilter(key, "")}
							onResetSecurityFilter={() => setSearchSecurityFilter("all")}
						/>
					</div>
				) : null}
			</div>

			<ScrollArea
				className="min-h-0 flex-1"
				viewportClassName="p-3"
				label="Arama sonuçları"
			>
				{pagedResults.length === 0 ? (
					<EmptyState
						icon={<Search className="h-5 w-5" />}
						title="Sonuç bulunamadı"
						description="Farklı bir anahtar kelime veya filtre seçmeyi deneyin."
						label="Boş arama sonuçları"
						action={
							<Button
								type="button"
								variant="secondary"
								size="sm"
								onClick={clearAllFilters}
							>
								Filtreleri Temizle
							</Button>
						}
					/>
				) : (
					<ul className="space-y-2">
						{pagedResults.map((entry, index) => {
							const isSecure = entry.item.mode === "SECURE";
							const senderName = entry.item.fromName || "Kullanıcı";
							return (
								<li
									key={`${entry.kind}-${entry.id || index}`}
									className="group relative rounded-xl border border-border bg-surface-2/60 p-2.5 transition-colors hover:bg-surface-3/70"
								>
									<div className="mb-1.5 flex items-center justify-between gap-2">
										<div className="flex min-w-0 items-center gap-2">
											<Avatar name={senderName} size="sm" />
											<span className="truncate text-sm font-medium text-foreground">
												{senderName}
											</span>
											<span className="shrink-0 text-[13px] text-muted-foreground">
												{formatTime(entry.timestamp)}
											</span>
										</div>

										<span
											title={isSecure ? "Şifreli" : "Şifresiz"}
											className={
												isSecure
													? "inline-flex shrink-0 text-success group-hover:opacity-0"
													: "inline-flex shrink-0 text-warning group-hover:opacity-0"
											}
										>
											{isSecure ? (
												<ShieldCheck
													className="h-3.5 w-3.5"
													aria-hidden="true"
												/>
											) : (
												<ShieldAlert
													className="h-3.5 w-3.5"
													aria-hidden="true"
												/>
											)}
										</span>
									</div>

									<div className="pointer-events-none absolute top-2 right-2 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
										<Button
											type="button"
											variant="secondary"
											size="sm"
											onClick={() => jumpToTimelineEntry(entry.id)}
											className="h-7 px-2 text-[13px]"
										>
											Git
										</Button>
									</div>

									{entry.kind === "message" ? (
										<p className="line-clamp-3 text-[13px] leading-snug text-muted-foreground">
											{highlightMatches(entry.item.text, compiled.textQuery)}
										</p>
									) : (
										<div className="flex items-center gap-2 text-[13px] text-foreground">
											<FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
											<span className="truncate">
												{highlightMatches(
													entry.item.fileName,
													compiled.textQuery,
												)}
											</span>
											<span className="shrink-0 text-muted-foreground">
												({formatFileSize(entry.item.sizeBytes)})
											</span>
										</div>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</ScrollArea>

			{sortedResults.length > PAGE_SIZE ? (
				<div className="flex shrink-0 items-center justify-between border-t border-border px-3 py-2">
					<Button
						type="button"
						variant="secondary"
						size="sm"
						disabled={safePage <= 1}
						onClick={() => setPage((p) => Math.max(1, p - 1))}
					>
						<ChevronLeft className="h-4 w-4" />
						<span>Önceki</span>
					</Button>

					<Badge size="md" outline>
						{safePage} / {totalPages}
					</Badge>

					<Button
						type="button"
						variant="secondary"
						size="sm"
						disabled={safePage >= totalPages}
						onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
					>
						<span>Sonraki</span>
						<ChevronRight className="h-4 w-4" />
					</Button>
				</div>
			) : null}
		</aside>
	);
}
