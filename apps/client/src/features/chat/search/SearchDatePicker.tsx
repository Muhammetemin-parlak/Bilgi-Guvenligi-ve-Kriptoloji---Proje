import { useMemo } from "react";
import { Calendar } from "@/components/ui";
import { useResettableState } from "@/hooks";
import { dateKeyToDate, dateToDateKey } from "@/lib/formatters";
import { SearchSubmenuBackButton } from "./SearchDropdownPrimitives";
import { parseDateKeyToRange } from "./search-filters";

export interface SearchDatePickerProps {
	value: string;
	onSelect: (dateKey: string) => void;
	onBack?: () => void;
	title?: string;
}

export function SearchDatePicker({
	value,
	onSelect,
	onBack,
	title,
}: SearchDatePickerProps) {
	const selectedDate = useMemo(() => dateKeyToDate(value), [value]);

	const [manualInput, setManualInput] = useResettableState(value, value);

	return (
		<div className="space-y-2.5">
			{onBack ? (
				<SearchSubmenuBackButton label={title ?? "Geri"} onBack={onBack} />
			) : null}

			<Calendar
				locale="tr-TR"
				showToday
				value={selectedDate}
				onChange={(date) => onSelect(dateToDateKey(date))}
				className="w-full"
			/>

			<div className="flex items-center gap-1.5 pt-1">
				<input
					type="text"
					value={manualInput}
					onChange={(event) => {
						const next = event.target.value;
						setManualInput(next);
						if (parseDateKeyToRange(next)) {
							onSelect(next);
						}
					}}
					placeholder="YYYY-AA-GG"
					aria-label="Tarih yazın"
					className="h-8 flex-1 rounded-[calc(var(--radius-control)-2px)] border border-border bg-surface-2 px-2.5 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-border-strong focus:outline-none"
				/>
			</div>
		</div>
	);
}
