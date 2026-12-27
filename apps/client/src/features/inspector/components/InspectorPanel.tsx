import {
	ArrowLeft,
	ChevronLeft,
	ChevronRight,
	Pause,
	Play,
	Radar,
	Search,
	Trash2,
} from "lucide-react";
import { type UIEvent, useCallback, useEffect, useState } from "react";
import { setRightPanel } from "@/app/workspace-ui-store";
import { SidePanelHeader } from "@/components/SidePanelHeader";
import { Button, ScrollArea } from "@/components/ui";
import { jumpToTimelineEntry } from "@/features/chat";
import { cn } from "@/lib/utils";
import { clearWireFrames } from "@/transport";
import { useInspectorPackets } from "../hooks/useInspectorPackets";
import {
	type FrameViewMode,
	InspectorFrameHeader,
	InspectorFrameTab,
} from "./InspectorFrameTab";
import {
	InspectorStreamHeader,
	InspectorStreamTab,
} from "./InspectorStreamTab";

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
	const [frameViewMode, setFrameViewMode] = useState<FrameViewMode>("summary");
	const [isSearchOpen, setIsSearchOpen] = useState(false);
	const [viewportMetrics, setViewportMetrics] = useState({
		scrollTop: 0,
		viewportHeight: 600,
	});
	const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
		const el = event.currentTarget;
		const scrollTop = el.scrollTop;
		const viewportHeight = el.clientHeight || 600;
		setViewportMetrics((prev) =>
			prev.scrollTop === scrollTop && prev.viewportHeight === viewportHeight
				? prev
				: { scrollTop, viewportHeight },
		);
	}, []);
	const {
		activeTab,
		setActiveTab,
		streamFilter,
		setStreamFilter,
		searchQuery,
		setSearchQuery,
		isPaused,
		bufferedCount,
		liveFrameCount,
		activePackets,
		filteredPackets,
		resolvedFrameIndex,
		selectedPacket,
		selectPacketAndInspect,
		handleTogglePause,
		handleSelectPreviousFrame,
		handleSelectNextFrame,
	} = useInspectorPackets(roomId);

	const isFrameView = activeTab === "frame";
	const packetIndex = Math.max(0, resolvedFrameIndex);

	const handleBackToStream = useCallback(() => {
		setViewportMetrics((prev) =>
			prev.scrollTop === 0 ? prev : { ...prev, scrollTop: 0 },
		);
		setActiveTab("stream");
	}, [setActiveTab]);

	useEffect(() => {
		if (!isFrameView) {
			return;
		}
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) {
				return;
			}
			const target = event.target as HTMLElement | null;
			if (
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable)
			) {
				return;
			}
			if (event.key === "ArrowLeft") {
				event.preventDefault();
				handleSelectPreviousFrame();
			} else if (event.key === "ArrowRight") {
				event.preventDefault();
				handleSelectNextFrame();
			} else if (event.key === "Escape") {
				event.preventDefault();
				handleBackToStream();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [
		isFrameView,
		handleSelectPreviousFrame,
		handleSelectNextFrame,
		handleBackToStream,
	]);

	return (
		<aside
			className={cn("flex h-full w-full flex-col bg-surface-1", className)}
		>
			{isFrameView ? (
				<SidePanelHeader
					icon={
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={handleBackToStream}
							aria-label="Akış listesine dön"
							title="Akışa dön"
							className="-ml-1.5 size-8 shrink-0 p-0 text-muted-foreground hover:text-foreground"
						>
							<ArrowLeft className="h-4 w-4" />
						</Button>
					}
					title={selectedPacket?.envelopeType ?? "İnceleyici"}
					actions={
						selectedPacket ? (
							<div className="flex items-center gap-0.5">
								<Button
									type="button"
									variant="ghost"
									size="sm"
									disabled={packetIndex <= 0}
									onClick={handleSelectPreviousFrame}
									aria-label="Önceki çerçeve"
									title="Önceki çerçeve"
									className="size-7 p-0"
								>
									<ChevronLeft className="h-4 w-4" />
								</Button>
								<span className="px-1 text-[13px] font-medium text-foreground tabular-nums">
									{packetIndex + 1} / {activePackets.length}
								</span>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									disabled={packetIndex >= activePackets.length - 1}
									onClick={handleSelectNextFrame}
									aria-label="Sonraki çerçeve"
									title="Sonraki çerçeve"
									className="size-7 p-0"
								>
									<ChevronRight className="h-4 w-4" />
								</Button>
							</div>
						) : undefined
					}
					onClose={() => setRightPanel(null)}
					closeLabel="İnceleyiciyi kapat"
				/>
			) : (
				<SidePanelHeader
					icon={<Radar className="h-4 w-4 shrink-0 text-primary" />}
					title="İnceleyici"
					actions={
						<>
							<Button
								type="button"
								variant={isSearchOpen ? "secondary" : "ghost"}
								size="sm"
								onClick={() => {
									setIsSearchOpen((prev) => {
										if (prev) {
											setSearchQuery("");
										}
										return !prev;
									});
								}}
								aria-label={isSearchOpen ? "Aramayı kapat" : "Çerçeve ara"}
								title={isSearchOpen ? "Aramayı kapat" : "Çerçeve ara"}
								className="size-8 p-0"
							>
								<Search className="h-4 w-4" />
							</Button>
							<Button
								type="button"
								variant={isPaused ? "secondary" : "ghost"}
								size="sm"
								onClick={handleTogglePause}
								aria-label={isPaused ? "Akışı devam ettir" : "Akışı duraklat"}
								title={
									isPaused
										? bufferedCount > 0
											? `Devam ettir (+${bufferedCount} yeni)`
											: "Devam ettir"
										: "Akışı duraklat"
								}
								className="size-8 p-0"
							>
								{isPaused ? (
									<Play className="h-4 w-4" />
								) : (
									<Pause className="h-4 w-4" />
								)}
							</Button>
							{liveFrameCount > 0 ? (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={clearWireFrames}
									aria-label="Canlı çerçeveleri temizle"
									title="Canlı çerçeveleri temizle"
									className="size-8 p-0 text-muted-foreground hover:text-destructive"
								>
									<Trash2 className="h-4 w-4" />
								</Button>
							) : null}
						</>
					}
					onClose={() => setRightPanel(null)}
					closeLabel="İnceleyiciyi kapat"
				/>
			)}

			{isFrameView ? (
				selectedPacket ? (
					<InspectorFrameHeader
						packet={selectedPacket}
						viewMode={frameViewMode}
						onViewModeChange={setFrameViewMode}
						onJumpToEntry={jumpToTimelineEntry}
					/>
				) : null
			) : (
				<InspectorStreamHeader
					activeFilter={streamFilter}
					onFilterChange={setStreamFilter}
					isSearchOpen={isSearchOpen}
					searchQuery={searchQuery}
					onSearchQueryChange={setSearchQuery}
					isPaused={isPaused}
					bufferedCount={bufferedCount}
				/>
			)}

			<ScrollArea
				key={activeTab}
				className="min-h-0 flex-1"
				viewportClassName={isFrameView ? "pb-4" : undefined}
				onScroll={handleScroll}
				label="İnceleyici içeriği"
			>
				{isFrameView ? (
					<InspectorFrameTab packet={selectedPacket} viewMode={frameViewMode} />
				) : (
					<InspectorStreamTab
						packets={filteredPackets}
						onSelectPacket={selectPacketAndInspect}
						scrollTop={viewportMetrics.scrollTop}
						viewportHeight={viewportMetrics.viewportHeight}
					/>
				)}
			</ScrollArea>
		</aside>
	);
}
