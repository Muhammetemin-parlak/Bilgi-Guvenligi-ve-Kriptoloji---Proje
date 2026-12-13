import { useSelector } from "@tanstack/react-store";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { setSearchPanelOpen } from "@/app/workspace-ui-store";
import {
	Button,
	DatePicker,
	Dialog,
	DialogContent,
	MultiSelect,
	type MultiSelectOption,
	ScrollArea,
	Select,
} from "@/components/ui";
import { useRoomMembers } from "@/features/rooms";
import { dateKeyToDate, dateToDateKey } from "@/lib/formatters";
import {
	chatSearchStore,
	replaceSearchFilters,
	type SecurityFilter,
	setFiltersDialogOpen,
	setSearchSecurityFilter,
} from "../store/chat-search-store";
import {
	cloneSearchFilters,
	createEmptySearchFilters,
	DATE_FILTER_LABELS,
	DATE_FILTER_ORDER,
	type DateFilterKey,
	MEDIA_CONTENT_LABELS,
	MEDIA_CONTENT_ORDER,
	type MediaContentType,
	normalizeTr,
	SECURITY_FILTER_LABELS,
	type SearchFilters,
} from "./search-filters";

export interface SearchFiltersDialogProps {
	roomId: string;
}

const DATE_KEY_OPTIONS = DATE_FILTER_ORDER.map((key) => ({
	value: key,
	label: DATE_FILTER_LABELS[key],
}));

const MEDIA_OPTIONS: MultiSelectOption[] = MEDIA_CONTENT_ORDER.map((type) => {
	const raw = MEDIA_CONTENT_LABELS[type];
	return {
		value: type,
		label: raw.charAt(0).toLocaleUpperCase("tr-TR") + raw.slice(1),
	};
});

const SECURITY_OPTIONS: Array<{ value: SecurityFilter; label: string }> = [
	{ value: "all", label: SECURITY_FILTER_LABELS.all },
	{ value: "secure", label: SECURITY_FILTER_LABELS.secure },
	{ value: "insecure", label: SECURITY_FILTER_LABELS.insecure },
];

export function SearchFiltersDialog({ roomId }: SearchFiltersDialogProps) {
	const isOpen = useSelector(chatSearchStore, (s) => s.isFiltersDialogOpen);
	const members = useRoomMembers(roomId);

	const [draftFilters, setDraftFilters] = useState<SearchFilters>(() =>
		cloneSearchFilters(chatSearchStore.state.searchFilters),
	);
	const [draftSecurity, setDraftSecurity] = useState<SecurityFilter>(
		() => chatSearchStore.state.searchSecurityFilter,
	);
	const [dateRows, setDateRows] = useState<DateFilterKey[]>([]);
	const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null);

	useEffect(() => {
		if (!isOpen) return;
		const { searchFilters, searchSecurityFilter } = chatSearchStore.state;
		const cloned = cloneSearchFilters(searchFilters);
		setDraftFilters(cloned);
		setDraftSecurity(searchSecurityFilter);
		setDateRows(
			DATE_FILTER_ORDER.filter((key) => cloned[key].trim().length > 0),
		);
	}, [isOpen]);

	const memberOptions = useMemo<MultiSelectOption[]>(() => {
		const seen = new Set<string>();
		const options: MultiSelectOption[] = [];
		for (const member of members) {
			const normalized = normalizeTr(member.name);
			if (!normalized || seen.has(normalized)) continue;
			seen.add(normalized);
			options.push({ value: member.name, label: member.name });
		}
		return options;
	}, [members]);

	const remainingDateKeys = DATE_FILTER_ORDER.filter(
		(key) => !dateRows.includes(key),
	);

	function handleAddDateRow() {
		const nextKey = remainingDateKeys[0];
		if (!nextKey) return;
		const todayKey = dateToDateKey(new Date());
		setDateRows((prev) => [...prev, nextKey]);
		setDraftFilters((prev) => ({
			...prev,
			[nextKey]: prev[nextKey] || todayKey,
		}));
	}

	function handleRemoveDateRow(key: DateFilterKey) {
		setDateRows((prev) => prev.filter((item) => item !== key));
		setDraftFilters((prev) => ({
			...prev,
			[key]: "",
		}));
	}

	function handleChangeDateRowKey(
		oldKey: DateFilterKey,
		newKey: DateFilterKey,
	) {
		if (oldKey === newKey) return;
		const targetAlreadyUsed = dateRows.includes(newKey);

		setDraftFilters((prev) => {
			if (targetAlreadyUsed) {
				return {
					...prev,
					[oldKey]: prev[newKey],
					[newKey]: prev[oldKey],
				};
			}
			return {
				...prev,
				[newKey]: prev[oldKey],
				[oldKey]: "",
			};
		});

		if (targetAlreadyUsed) {
			setDateRows((prev) =>
				prev.map((item) => {
					if (item === oldKey) return newKey;
					if (item === newKey) return oldKey;
					return item;
				}),
			);
		} else {
			setDateRows((prev) =>
				prev.map((item) => (item === oldKey ? newKey : item)),
			);
		}
	}

	function handleClearDraft() {
		setDraftFilters(createEmptySearchFilters());
		setDraftSecurity("all");
		setDateRows([]);
	}

	function handleApply() {
		replaceSearchFilters(draftFilters);
		setSearchSecurityFilter(draftSecurity);
		setFiltersDialogOpen(false);
		setSearchPanelOpen(true);
	}

	const activeDraftCount =
		draftFilters.from.length +
		draftFilters.has.length +
		(draftFilters.before.trim() ? 1 : 0) +
		(draftFilters.during.trim() ? 1 : 0) +
		(draftFilters.after.trim() ? 1 : 0) +
		(draftSecurity !== "all" ? 1 : 0);

	return (
		<Dialog open={isOpen} onOpenChange={setFiltersDialogOpen}>
			<DialogContent
				title="Filtreler"
				className="!w-[min(calc(100vw-2rem),480px)] !overflow-visible"
			>
				<div
					ref={setOverlayHost}
					className="pointer-events-none absolute inset-0 z-50"
				/>

				<ScrollArea
					maxHeight="min(540px, calc(100dvh - 13rem))"
					fade={16}
					label="Filtre seçenekleri"
					className="-mx-2"
					viewportClassName="space-y-5 px-2 py-1"
				>
					<MultiSelect
						label="Gönderen"
						description="Seçili kullanıcılardan herhangi biri tarafından gönderilenler"
						placeholder="Üye seçin..."
						emptyText="Odada üye bulunamadı"
						options={memberOptions}
						value={draftFilters.from}
						onValueChange={(from) =>
							setDraftFilters((prev) => ({ ...prev, from }))
						}
						maxVisible={3}
						portalContainer={overlayHost}
					/>

					<MultiSelect
						label="İçerir"
						description="Seçili veri türlerinden herhangi birini içerenler"
						placeholder="Herhangi bir içerik"
						options={MEDIA_OPTIONS}
						value={draftFilters.has}
						onValueChange={(next) =>
							setDraftFilters((prev) => ({
								...prev,
								has: next as MediaContentType[],
							}))
						}
						maxVisible={3}
						portalContainer={overlayHost}
					/>

					<section className="grid gap-2">
						<h3 className="text-sm font-medium text-foreground">Tarih</h3>

						{dateRows.map((rowKey) => (
							<div key={rowKey} className="flex items-center gap-2">
								<div className="w-32 shrink-0">
									<Select
										label="Tarih koşulu"
										hideLabel
										value={rowKey}
										onValueChange={(next) =>
											handleChangeDateRowKey(rowKey, next as DateFilterKey)
										}
										options={DATE_KEY_OPTIONS}
									/>
								</div>

								<div className="min-w-0 flex-1">
									<DatePicker
										label="Tarih"
										hideLabel
										locale="tr-TR"
										showToday
										placeholder="Tarih seçin..."
										value={dateKeyToDate(draftFilters[rowKey])}
										onChange={(date) =>
											setDraftFilters((prev) => ({
												...prev,
												[rowKey]: date ? dateToDateKey(date) : "",
											}))
										}
										portalContainer={overlayHost}
									/>
								</div>

								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => handleRemoveDateRow(rowKey)}
									aria-label="Tarih filtresini kaldır"
									className="h-10 w-10 shrink-0 px-0 text-muted-foreground hover:text-destructive"
								>
									<Trash2 className="h-4 w-4" />
								</Button>
							</div>
						))}

						{remainingDateKeys.length > 0 ? (
							<Button
								type="button"
								variant="secondary"
								size="md"
								onClick={handleAddDateRow}
								className="w-full"
							>
								<Plus className="h-4 w-4" />
								<span>Tarih ekle</span>
							</Button>
						) : null}

						<p className="text-[13px] text-muted-foreground">
							Mesajın gönderildiği tarih
						</p>
					</section>

					<Select
						label="Güvenlik Durumu"
						description="Mesaj ve dosya aktarımının şifreleme durumu"
						placeholder="Tümü"
						value={draftSecurity}
						onValueChange={(next) => setDraftSecurity(next as SecurityFilter)}
						options={SECURITY_OPTIONS}
					/>
				</ScrollArea>

				<div className="mx-[calc(var(--space-6)*-1)] mb-[calc(var(--space-6)*-1)] mt-6 flex items-center justify-between gap-2 rounded-b-[calc(var(--radius-surface)-1px)] border-t border-border bg-[var(--surface-raised)]/95 px-[var(--space-6)] py-3.5 backdrop-blur-md">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={activeDraftCount === 0}
						onClick={handleClearDraft}
						className="text-primary hover:text-primary"
					>
						{activeDraftCount > 0
							? `Filtreleri Temizle (${activeDraftCount})`
							: "Filtreleri Temizle"}
					</Button>

					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="secondary"
							size="sm"
							onClick={() => setFiltersDialogOpen(false)}
						>
							İptal
						</Button>
						<Button
							type="button"
							variant="primary"
							size="sm"
							onClick={handleApply}
						>
							Filtreleri Uygula
						</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
