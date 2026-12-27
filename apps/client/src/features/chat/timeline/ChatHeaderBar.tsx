import { useSelector } from "@tanstack/react-store";
import { PanelLeft, Radar } from "lucide-react";
import { memo } from "react";
import {
	type RightPanelMode,
	workspaceUiStore,
} from "@/app/workspace-ui-store";
import { Button } from "@/components/ui";
import { ExpandingSearchBar } from "../search/ExpandingSearchBar";
import { SearchFiltersDialog } from "../search/SearchFiltersDialog";
import { chatSearchStore } from "../store/chat-search-store";
import { RoomTtlBadge } from "./RoomTtlBadge";

export interface ChatHeaderBarProps {
	roomId: string;
	isRoomsPanelOpen: boolean;
	onToggleRoomsPanel: () => void;
	roomExpiresAt: number | null;
	activeRightPanel: RightPanelMode;
	onToggleInspectorPanel: () => void;
	onPreloadInspector?: () => void;
}

export const ChatHeaderBar = memo(function ChatHeaderBar({
	roomId,
	isRoomsPanelOpen,
	onToggleRoomsPanel,
	roomExpiresAt,
	activeRightPanel,
	onToggleInspectorPanel,
	onPreloadInspector,
}: ChatHeaderBarProps) {
	const isSearchPanelOpen = useSelector(
		workspaceUiStore,
		(state) => state.isSearchPanelOpen,
	);
	const isFiltersDialogOpen = useSelector(
		chatSearchStore,
		(state) => state.isFiltersDialogOpen,
	);

	const isInspectorActive =
		activeRightPanel === "inspector" && !isSearchPanelOpen;

	return (
		<>
			<header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-border bg-surface-1 px-4">
				<div className="flex min-w-0 items-center justify-self-start">
					<Button
						type="button"
						variant={isRoomsPanelOpen ? "secondary" : "ghost"}
						size="sm"
						onClick={onToggleRoomsPanel}
						aria-label="Oda ve üye panelini aç veya kapat"
						aria-pressed={isRoomsPanelOpen}
						title="Oda ve Üyeler"
						className="size-8 p-0"
					>
						<PanelLeft className="h-4 w-4" />
					</Button>
				</div>

				<RoomTtlBadge expiresAt={roomExpiresAt} />

				<div className="flex min-w-0 items-center gap-1.5 justify-self-end">
					<ExpandingSearchBar roomId={roomId} />

					<Button
						type="button"
						variant={isInspectorActive ? "secondary" : "ghost"}
						size="sm"
						onMouseEnter={onPreloadInspector}
						onFocus={onPreloadInspector}
						onClick={onToggleInspectorPanel}
						aria-label="İnceleyici panelini aç veya kapat"
						aria-pressed={isInspectorActive}
						title="İnceleyici"
						className="size-8 p-0"
					>
						<Radar className="h-4 w-4" />
					</Button>
				</div>
			</header>

			{isFiltersDialogOpen ? <SearchFiltersDialog roomId={roomId} /> : null}
		</>
	);
});
