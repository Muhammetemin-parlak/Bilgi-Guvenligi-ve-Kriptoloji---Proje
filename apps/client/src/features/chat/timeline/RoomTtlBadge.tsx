import { Clock } from "lucide-react";
import { memo } from "react";
import { Badge } from "@/components/ui";
import { useCountdown } from "@/hooks";
import { formatCountdown } from "@/lib/formatters";

const LOW_TIME_THRESHOLD_MS = 5 * 60_000;

export interface RoomTtlBadgeProps {
	expiresAt: number | null;
}

export const RoomTtlBadge = memo(function RoomTtlBadge({
	expiresAt,
}: RoomTtlBadgeProps) {
	const { remainingMs, isExpired } = useCountdown(expiresAt);
	const isLowTime =
		remainingMs !== null &&
		remainingMs > 0 &&
		remainingMs <= LOW_TIME_THRESHOLD_MS;

	return (
		<div title="Oda Yaşam Süresi (TTL)" className="justify-self-center">
			<Badge
				size="md"
				pill
				tone={isExpired || isLowTime ? "warning" : "neutral"}
				icon={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
			>
				<span className="tabular-nums">
					{remainingMs === null
						? "Süresiz"
						: isExpired
							? "Süre doldu"
							: formatCountdown(remainingMs)}
				</span>
			</Badge>
		</div>
	);
});
