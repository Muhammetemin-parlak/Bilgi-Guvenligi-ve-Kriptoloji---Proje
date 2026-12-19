import { Radar } from "lucide-react";
import { setRightPanel } from "@/app/workspace-ui-store";
import { SidePanelHeader } from "@/components/SidePanelHeader";
import { ScrollArea } from "@/components/ui";
import { jumpToTimelineEntry } from "@/features/chat";
import { cn } from "@/lib/utils";
import { clearWireFrames } from "@/transport";
import { useInspectorPackets } from "../hooks/useInspectorPackets";
import { InspectorFrameTab } from "./InspectorFrameTab";
import { InspectorStreamTab } from "./InspectorStreamTab";

export interface InspectorPanelProps {
	roomId: string;
	className?: string;
}

export function InspectorPanel({ roomId, className }: InspectorPanelProps) {
	// Remount the room-keyed view on navigation so local capture state and the
	// inspect nonce reset naturally (safe under React StrictMode).
	return (
		<InspectorRoomPanel key={roomId} roomId={roomId} className={className} />
	);
}

function InspectorRoomPanel({ roomId, className }: InspectorPanelProps) {
	const {
		activeTab,
		setActiveTab,
		streamFilter,
		setStreamFilter,
		isPaused,
		bufferedCount,
		liveFrameCount,
		activePackets,
		filteredPackets,
		streamStats,
		resolvedFrameIndex,
		selectedPacket,
		selectPacketAndInspect,
		handleTogglePause,
		handleSelectPreviousFrame,
		handleSelectNextFrame,
	} = useInspectorPackets(roomId);

	return (
		<aside
			className={cn("flex h-full w-full flex-col bg-surface-1", className)}
		>
			<SidePanelHeader
				icon={<Radar className="h-4 w-4 shrink-0 text-primary" />}
				title="İnceleyici"
				onClose={() => setRightPanel(null)}
				closeLabel="İnceleyiciyi kapat"
			/>

			<ScrollArea
				className="min-h-0 flex-1"
				viewportClassName="px-4 pt-3 pb-4"
				label="İnceleyici içeriği"
			>
				{activeTab === "stream" ? (
					<InspectorStreamTab
						packets={filteredPackets}
						stats={streamStats}
						activeFilter={streamFilter}
						onFilterChange={setStreamFilter}
						selectedPacketId={selectedPacket?.id ?? null}
						onSelectPacket={selectPacketAndInspect}
						isPaused={isPaused}
						bufferedCount={bufferedCount}
						onTogglePause={handleTogglePause}
						liveFrameCount={liveFrameCount}
						onClearLiveFrames={clearWireFrames}
					/>
				) : null}

				{activeTab === "frame" ? (
					<InspectorFrameTab
						packet={selectedPacket}
						packetIndex={Math.max(0, resolvedFrameIndex)}
						totalCount={activePackets.length}
						onBack={() => setActiveTab("stream")}
						onSelectPrevious={handleSelectPreviousFrame}
						onSelectNext={handleSelectNextFrame}
						onJumpToEntry={jumpToTimelineEntry}
					/>
				) : null}
			</ScrollArea>
		</aside>
	);
}
