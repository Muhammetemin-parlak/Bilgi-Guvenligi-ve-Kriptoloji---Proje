import { memo } from "react";
import {
	formatDayDividerLabel,
	formatFullDate,
	getLocalDayKey,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";

export interface TimelineDayDividerProps {
	timestamp: number;
	isFirst?: boolean;
	className?: string;
}

export const TimelineDayDivider = memo(function TimelineDayDivider({
	timestamp,
	isFirst = false,
	className,
}: TimelineDayDividerProps) {
	const dayKey = getLocalDayKey(timestamp);
	const label = formatDayDividerLabel(timestamp);
	const fullDate = formatFullDate(timestamp);

	if (!label) {
		return null;
	}

	return (
		<div
			className={cn(
				"flex select-none items-center gap-3 px-4",
				isFirst ? "mt-0.5 mb-3" : "my-4",
				className,
			)}
		>
			<div className="h-px flex-1 bg-border/70" aria-hidden="true" />
			<div className="text-sm font-medium text-muted-foreground">
				<time dateTime={dayKey} title={fullDate}>
					{label}
				</time>
			</div>
			<div className="h-px flex-1 bg-border/70" aria-hidden="true" />
		</div>
	);
});
