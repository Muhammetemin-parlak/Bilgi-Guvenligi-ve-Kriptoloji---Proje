import type { CSSProperties, ReactNode } from "react";
import { PopoverContent } from "@/components/ui";
import { cn } from "@/lib/utils";

const DEFAULT_POPOVER_STYLE: CSSProperties = {
	maxHeight:
		"min(var(--radix-popover-content-available-height), calc(100dvh - 24px))",
	maxWidth: "calc(100vw - 24px)",
	minWidth: "min(12rem, calc(100vw - 24px))",
	width: "min(24rem, calc(100vw - 24px))",
};

export interface DetailsPopoverContentProps {
	ariaLabel: string;
	align?: "start" | "center" | "end";
	side?: "top" | "right" | "bottom" | "left";
	sideOffset?: number;
	collisionPadding?: number;
	width?: string;
	className?: string;
	children: ReactNode;
}

export function DetailsPopoverContent({
	ariaLabel,
	align = "end",
	side = "top",
	sideOffset = 8,
	collisionPadding = 12,
	width,
	className,
	children,
}: DetailsPopoverContentProps) {
	return (
		<PopoverContent
			aria-label={ariaLabel}
			align={align}
			side={side}
			sideOffset={sideOffset}
			collisionPadding={collisionPadding}
			className={cn("overflow-y-auto text-[13px]", className)}
			style={
				width ? { ...DEFAULT_POPOVER_STYLE, width } : DEFAULT_POPOVER_STYLE
			}
		>
			<dl className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5">
				{children}
			</dl>
		</PopoverContent>
	);
}
