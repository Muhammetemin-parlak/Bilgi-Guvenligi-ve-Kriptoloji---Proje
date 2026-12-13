import { AlertCircle } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface ErrorHoverCardProps {
	reason: string;
	children: ReactNode;
}

export function ErrorHoverCard({ reason, children }: ErrorHoverCardProps) {
	const [open, setOpen] = useState(false);
	const closeTimerRef = useRef<number | null>(null);

	const clearCloseTimer = () => {
		if (closeTimerRef.current !== null) {
			window.clearTimeout(closeTimerRef.current);
			closeTimerRef.current = null;
		}
	};

	const handleOpen = () => {
		clearCloseTimer();
		setOpen(true);
	};

	const handleScheduleClose = () => {
		clearCloseTimer();
		closeTimerRef.current = window.setTimeout(() => {
			setOpen(false);
		}, 80);
	};

	useEffect(() => {
		return () => {
			if (closeTimerRef.current !== null) {
				window.clearTimeout(closeTimerRef.current);
			}
		};
	}, []);

	return (
		<Popover open={open} onOpenChange={setOpen} modal={false}>
			<PopoverTrigger
				asChild
				onMouseEnter={handleOpen}
				onMouseLeave={handleScheduleClose}
				onFocus={handleOpen}
				onBlur={handleScheduleClose}
			>
				{children}
			</PopoverTrigger>
			<PopoverContent
				role="tooltip"
				side="top"
				align="center"
				sideOffset={6}
				collisionPadding={10}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => event.preventDefault()}
				className="pointer-events-none w-auto max-w-xs px-2.5 py-1.5 text-[13px] leading-snug text-foreground"
				style={{ minWidth: 0, padding: "0.375rem 0.625rem" }}
			>
				{reason}
			</PopoverContent>
		</Popover>
	);
}

export interface ErrorStatusTriggerProps {
	reason: string;
	label?: string;
	ariaLabel?: string;
	className?: string;
}

export function ErrorStatusTrigger({
	reason,
	label,
	ariaLabel = "Hata ayrıntıları",
	className,
}: ErrorStatusTriggerProps) {
	return (
		<ErrorHoverCard reason={reason}>
			<button
				type="button"
				aria-label={ariaLabel}
				className={cn(
					"inline-flex items-center gap-1 rounded text-destructive transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
					className,
				)}
			>
				<AlertCircle className="h-3.5 w-3.5 shrink-0" />
				{label ? <span>{label}</span> : null}
			</button>
		</ErrorHoverCard>
	);
}
