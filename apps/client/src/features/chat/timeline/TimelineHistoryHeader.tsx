import { Hash, Lock } from "lucide-react";
import { memo } from "react";
import { Skeleton } from "@/components/ui";

export interface TimelineHistoryHeaderProps {
	isLoading: boolean;
	hasMore: boolean;
	hasEntries: boolean;
	roomName: string;
	isPrivate?: boolean;
	description?: string;
}

export const TimelineHistoryHeader = memo(function TimelineHistoryHeader({
	isLoading,
	hasMore,
	hasEntries,
	roomName,
	isPrivate = false,
	description,
}: TimelineHistoryHeaderProps) {
	if (isLoading) {
		return (
			<div className="mb-3 space-y-3 px-4 pt-2">
				<Skeleton avatar lines={2} label="Eski mesajlar yükleniyor" />
				<Skeleton avatar lines={2} label="Eski mesajlar yükleniyor" />
				<Skeleton avatar lines={2} label="Eski mesajlar yükleniyor" />
			</div>
		);
	}

	if (hasMore) {
		return null;
	}

	return (
		<div className="flex select-none flex-col items-start px-4 pt-8 pb-6 text-left">
			<div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-3 text-foreground">
				{isPrivate ? (
					<Lock className="h-6 w-6 text-warning" aria-hidden="true" />
				) : (
					<Hash className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
				)}
			</div>
			<h2 className="mt-4 text-2xl font-bold tracking-tight text-foreground">
				{roomName} odasına hoş geldin!
			</h2>
			<p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
				{hasEntries
					? `Burası ${roomName} sohbetinin başlangıcı.`
					: `Burası ${roomName} sohbetinin başlangıcı. İlk mesajı göndererek veya bir dosya paylaşarak sohbeti başlatabilirsin.`}
			</p>
			{description ? (
				<p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground/80">
					{description}
				</p>
			) : null}
		</div>
	);
});
