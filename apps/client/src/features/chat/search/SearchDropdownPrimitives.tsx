import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SearchSubmenuBackButtonProps {
	label: string;
	onBack: () => void;
}

export function SearchSubmenuBackButton({
	label,
	onBack,
}: SearchSubmenuBackButtonProps) {
	return (
		<button
			type="button"
			onClick={onBack}
			className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-surface-4 hover:text-foreground"
		>
			<ChevronLeft className="h-3.5 w-3.5" />
			<span>{label}</span>
		</button>
	);
}

export interface SearchDropdownOptionProps {
	optionId: string;
	isActive: boolean;
	activeHighlightSpan: ReactNode;
	onOptionPointerMove: (optionId: string, isActive: boolean) => void;
	onSelect: () => void;
	className?: string;
	contentClassName?: string;
	children: ReactNode;
}

export function SearchDropdownOption({
	optionId,
	isActive,
	activeHighlightSpan,
	onOptionPointerMove,
	onSelect,
	className,
	contentClassName,
	children,
}: SearchDropdownOptionProps) {
	return (
		<button
			id={optionId}
			data-search-option={optionId}
			type="button"
			role="option"
			aria-selected={isActive}
			onPointerMove={() => onOptionPointerMove(optionId, isActive)}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onSelect}
			className={cn(
				"relative flex w-full items-center gap-2.5 rounded-[calc(var(--radius-control)-2px)] px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-surface-3/40",
				className,
			)}
		>
			{isActive ? activeHighlightSpan : null}
			<span
				className={cn(
					"relative z-[1] flex w-full items-center gap-2.5",
					contentClassName,
				)}
			>
				{children}
			</span>
		</button>
	);
}
