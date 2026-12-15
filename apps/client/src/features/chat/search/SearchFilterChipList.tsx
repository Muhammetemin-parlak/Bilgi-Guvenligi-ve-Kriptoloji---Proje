import type { SecurityFilter } from "../store/chat-search-store";
import {
	formatDateKeyLabel,
	MEDIA_CONTENT_LABELS,
	type MediaContentType,
	type SearchFilters,
	SECURITY_FILTER_LABELS,
} from "./search-filters";
import { SearchFilterChip } from "./SearchFilterChip";

export interface SearchFilterChipListProps {
	filters: SearchFilters;
	compact?: boolean;
	formatDates?: boolean;
	keyPrefix?: string;
	securityFilter?: SecurityFilter;
	onRemoveFrom: (name: string) => void;
	onRemoveHas: (media: MediaContentType) => void;
	onClearDate: (key: "before" | "during" | "after") => void;
	onResetSecurityFilter?: () => void;
}

export function SearchFilterChipList({
	filters,
	compact = false,
	formatDates = false,
	keyPrefix = "",
	securityFilter,
	onRemoveFrom,
	onRemoveHas,
	onClearDate,
	onResetSecurityFilter,
}: SearchFilterChipListProps) {
	const formatDate = (value: string) =>
		formatDates ? formatDateKeyLabel(value) : value;

	return (
		<>
			{filters.from.map((name) => (
				<SearchFilterChip
					key={`${keyPrefix}from-${name}`}
					compact={compact}
					prefix="gönderen"
					value={name}
					removeLabel={`${name} gönderen filtresini kaldır`}
					onRemove={() => onRemoveFrom(name)}
				/>
			))}

			{filters.has.map((media) => (
				<SearchFilterChip
					key={`${keyPrefix}has-${media}`}
					compact={compact}
					prefix="içerir"
					value={MEDIA_CONTENT_LABELS[media]}
					removeLabel={`${MEDIA_CONTENT_LABELS[media]} içerir filtresini kaldır`}
					onRemove={() => onRemoveHas(media)}
				/>
			))}

			{filters.before ? (
				<SearchFilterChip
					compact={compact}
					prefix="önce"
					value={formatDate(filters.before)}
					removeLabel="Önce tarih filtresini kaldır"
					onRemove={() => onClearDate("before")}
				/>
			) : null}

			{filters.during ? (
				<SearchFilterChip
					compact={compact}
					prefix="sırasında"
					value={formatDate(filters.during)}
					removeLabel="Sırasında tarih filtresini kaldır"
					onRemove={() => onClearDate("during")}
				/>
			) : null}

			{filters.after ? (
				<SearchFilterChip
					compact={compact}
					prefix="sonra"
					value={formatDate(filters.after)}
					removeLabel="Sonra tarih filtresini kaldır"
					onRemove={() => onClearDate("after")}
				/>
			) : null}

			{securityFilter && securityFilter !== "all" && onResetSecurityFilter ? (
				<SearchFilterChip
					compact={compact}
					prefix="durum"
					value={SECURITY_FILTER_LABELS[securityFilter]}
					removeLabel="Güvenlik durumu filtresini kaldır"
					onRemove={onResetSecurityFilter}
				/>
			) : null}
		</>
	);
}
