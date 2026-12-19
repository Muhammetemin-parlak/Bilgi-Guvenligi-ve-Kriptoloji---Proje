import CursorGrid from "@/components/effects/CursorGrid";
import { cn } from "@/lib/utils";

export interface BackdropCursorGridProps {
	className?: string;
}

/**
 * Shared decorative interactive grid backdrop used across Setup, Lobby,
 * and RoomJoinGate views with consistent Kuytu indigo/muted-grid styling.
 */
export function BackdropCursorGrid({ className }: BackdropCursorGridProps) {
	return (
		<div
			aria-hidden="true"
			className={cn("pointer-events-none absolute inset-0 z-0", className)}
		>
			<CursorGrid
				className="h-full w-full"
				cellSize={64}
				color="#9584ff"
				gridColor="#777783"
				maxOpacity={0.22}
				fillOpacity={0.015}
				gridOpacity={0.04}
				spotlight={0.1}
				ambient={0}
				edgeFade={0}
				clickPulse={false}
				intro
			/>
		</div>
	);
}
