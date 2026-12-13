import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface TransferCardFrameProps {
	icon: ReactNode;
	iconBoxClassName?: string;
	header?: ReactNode;
	actions?: ReactNode;
	shimmer?: boolean;
	className?: string;
	children: ReactNode;
}

export function TransferCardFrame({
	icon,
	iconBoxClassName,
	header,
	actions,
	shimmer = false,
	className,
	children,
}: TransferCardFrameProps) {
	return (
		<div
			className={cn(
				"relative flex w-lg max-w-full flex-col rounded-2xl border border-border/70 bg-surface-1 p-3 transition-colors",
				shimmer && "box-shimmer",
				className,
			)}
		>
			{header}
			<div className="flex items-center gap-3">
				<span
					className={cn(
						"flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border/60",
						iconBoxClassName,
					)}
				>
					{icon}
				</span>
				<div className="min-w-0 flex-1">{children}</div>
				{actions}
			</div>
		</div>
	);
}
