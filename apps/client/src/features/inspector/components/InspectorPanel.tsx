import { Radar } from "lucide-react";
import { setRightPanel } from "@/app/workspace-ui-store";
import { SidePanelHeader } from "@/components/SidePanelHeader";
import { ScrollArea, type Segment, SegmentedControl } from "@/components/ui";
import { jumpToTimelineEntry } from "@/features/chat";
import { cn } from "@/lib/utils";
import { clearWireFrames } from "@/transport";
import { useInspectorPackets } from "../hooks/useInspectorPackets";
import type { InspectorTab } from "../model/packet-model";
import { InspectorFrameTab } from "./InspectorFrameTab";
import { InspectorSessionTab } from "./InspectorSessionTab";
import { InspectorStreamTab } from "./InspectorStreamTab";

export interface InspectorPanelProps {
	roomId: string;
	className?: string;
}

const INSPECTOR_TABS: Segment[] = [
	{ value: "stream", label: "Akış" },
	{ value: "session", label: "Oturum" },
];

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

			<div className="shrink-0 px-4 pt-3 pb-1">
				<SegmentedControl
					fullWidth
					label="İnceleyici sekmeleri"
					options={INSPECTOR_TABS}
					value={activeTab === "session" ? "session" : "stream"}
					onValueChange={(next) => setActiveTab(next as InspectorTab)}
				/>
			</div>

			<ScrollArea
				className="min-h-0 flex-1"
				viewportClassName="px-4 pt-2 pb-4"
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

				{activeTab === "session" ? (
					<InspectorSessionTab roomId={roomId} />
				) : null}
			</ScrollArea>
		</aside>
	);
}
