import { Hash, Lock } from "lucide-react";
import { Badge } from "@/components/ui";
import type { RoomVisibility } from "@/types/domain";

export interface RoomVisibilityBadgeProps {
	visibility: RoomVisibility;
	size?: "sm" | "md";
	className?: string;
}

export function RoomVisibilityBadge({
	visibility,
	size,
	className,
}: RoomVisibilityBadgeProps) {
	const isPrivate = visibility === "private";
	return (
		<Badge
			size={size}
			tone="neutral"
			className={className}
			icon={
				isPrivate ? (
					<Lock className="h-3.5 w-3.5" />
				) : (
					<Hash className="h-3.5 w-3.5" />
				)
			}
		>
			{isPrivate ? "Özel oda" : "Herkese açık"}
		</Badge>
	);
}
