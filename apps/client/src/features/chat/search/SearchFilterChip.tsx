import { X } from "lucide-react";
import { memo } from "react";
import { cn } from "@/lib/utils";

export interface SearchFilterChipProps {
	prefix: string;
	value: string;
	removeLabel: string;
	onRemove: () => void;
	compact?: boolean;
	className?: string;
}

export const SearchFilterChip = memo(function SearchFilterChip({
	prefix,
	value,
	removeLabel,
	onRemove,
	compact = false,
	className,
}: SearchFilterChipProps) {
	return (
		<span
			className={cn(
				"inline-flex shrink-0 items-center gap-1 rounded-[calc(var(--radius-control)-4px)] border border-primary/25 bg-primary/15 py-0.5 text-[13px] text-foreground",
				compact ? "px-1.5 leading-none" : "px-2 font-medium",
				className,
			)}
		>
			<span className="text-muted-foreground">{prefix}:</span>
			<span
				className={cn(
					"truncate font-medium",
					compact ? "max-w-28 text-primary" : "max-w-36 text-foreground",
				)}
			>
				{value}
			</span>
			<button
				type="button"
				onClick={onRemove}
				aria-label={removeLabel}
				className="inline-flex h-4 w-4 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-primary/20 hover:text-foreground"
			>
				<X className="h-3 w-3" aria-hidden="true" />
			</button>
		</span>
	);
});
