import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface SidePanelHeaderProps {
	icon?: ReactNode;
	title: string;
	onClose: () => void;
	closeLabel: string;
	actions?: ReactNode;
	className?: string;
}

export function SidePanelHeader({
	icon,
	title,
	onClose,
	closeLabel,
	actions,
	className,
}: SidePanelHeaderProps) {
	return (
		<div
			className={cn(
				"flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4",
				className,
			)}
		>
			<div className="flex min-w-0 items-center gap-2">
				{icon}
				<h2 className="truncate text-base font-semibold text-foreground">
					{title}
				</h2>
			</div>

			<div className="flex shrink-0 items-center gap-1">
				{actions}
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={onClose}
					aria-label={closeLabel}
					title={closeLabel}
					className="size-8 p-0"
				>
					<X className="h-4 w-4" />
				</Button>
			</div>
		</div>
	);
}
