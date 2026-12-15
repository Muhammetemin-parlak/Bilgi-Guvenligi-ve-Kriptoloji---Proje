import { Ban, Info, ShieldAlert, ShieldCheck } from "lucide-react";
import { memo } from "react";
import { formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { ChatMessage, SystemMessageTone } from "@/types/domain";

export interface TimelineSystemMessageProps {
	message: ChatMessage;
	className?: string;
}

function getSystemIcon(tone: SystemMessageTone) {
	switch (tone) {
		case "success":
			return <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />;
		case "warning":
			return <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />;
		case "danger":
			return <Ban className="h-3.5 w-3.5" aria-hidden="true" />;
		default:
			return <Info className="h-3.5 w-3.5" aria-hidden="true" />;
	}
}

function getSystemTextTone(tone: SystemMessageTone): string {
	switch (tone) {
		case "success":
			return "text-success";
		case "warning":
			return "text-warning";
		case "danger":
			return "text-destructive";
		default:
			return "text-muted-foreground";
	}
}

export const TimelineSystemMessage = memo(function TimelineSystemMessage({
	message,
	className,
}: TimelineSystemMessageProps) {
	const tone: SystemMessageTone = message.systemTone ?? "info";

	return (
		<div
			data-entry-id={message.id}
			className={cn("my-4 flex select-none items-center gap-3 px-4", className)}
		>
			<div className="h-px flex-1 bg-border/70" aria-hidden="true" />
			<div
				className={cn(
					"inline-flex max-w-full items-center gap-1.5 text-center text-sm font-medium",
					getSystemTextTone(tone),
				)}
				title={formatTime(message.timestamp)}
			>
				<span className="shrink-0">{getSystemIcon(tone)}</span>
				<span className="min-w-0 whitespace-normal">{message.text}</span>
			</div>
			<div className="h-px flex-1 bg-border/70" aria-hidden="true" />
		</div>
	);
});
