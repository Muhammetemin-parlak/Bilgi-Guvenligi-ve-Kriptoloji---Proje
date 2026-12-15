import { Outlet } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { Radar } from "lucide-react";
import { lazy, Suspense, useEffect, useRef } from "react";
import { loadInspectorFeature } from "@/app/inspector-loader";
import { setRightPanel, workspaceUiStore } from "@/app/workspace-ui-store";
import { SidePanelHeader } from "@/components/SidePanelHeader";
import { ResizablePanel, ResizablePanels, Skeleton } from "@/components/ui";
import { SearchResultsPanel } from "@/features/chat";
import { OnlineMembersPanel } from "@/features/members";
import {
	CreateRoomDialog,
	JoinRoomDialog,
	joinRoomByIdWithRelay,
	RoomSidebar,
	roomStore,
	syncRoomsFromRelay,
} from "@/features/rooms";
import {
	connectSession,
	ProfileDrawer,
	SecurityCenterDrawer,
	sessionStore,
} from "@/features/session";
import { useActiveRoomId } from "@/hooks";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { appendRoomNotice, destroyRoomCascade } from "./room-lifecycle";

// Lazy-load the InspectorPanel so its bundle is only fetched when opened.
const InspectorPanel = lazy(() =>
	loadInspectorFeature().then((module) => ({
		default: module.InspectorPanel,
	})),
);

function InspectorPanelSkeleton() {
	return (
		<aside
			className="flex h-full w-full flex-col bg-surface-1"
			aria-label="İnceleyici yükleniyor"
		>
			<SidePanelHeader
				icon={<Radar className="h-4 w-4 shrink-0 text-primary" />}
				title="İnceleyici"
				onClose={() => setRightPanel(null)}
				closeLabel="İnceleyiciyi kapat"
			/>

			<div className="space-y-4 p-4">
				<Skeleton lines={1} label="İnceleyici sekmeleri yükleniyor" />
				<div className="rounded-xl border border-border/70 bg-surface-2/40 p-3">
					<Skeleton lines={2} label="Akış özeti yükleniyor" />
				</div>
				<div className="space-y-2.5">
					<div className="rounded-xl border border-border/70 bg-surface-2/40 p-3">
						<Skeleton lines={2} label="Çerçeve listesi yükleniyor" />
					</div>
					<div className="rounded-xl border border-border/70 bg-surface-2/40 p-3">
						<Skeleton lines={2} label="Çerçeve listesi yükleniyor" />
					</div>
					<div className="rounded-xl border border-border/70 bg-surface-2/40 p-3">
						<Skeleton lines={2} label="Çerçeve listesi yükleniyor" />
					</div>
				</div>
			</div>
		</aside>
	);
}

function ContextualPanel({
	mode,
	roomId,
}: {
	mode: "search" | "inspector";
	roomId: string;
}) {
	if (mode === "search") {
		return <SearchResultsPanel roomId={roomId} />;
	}
	return (
		<Suspense fallback={<InspectorPanelSkeleton />}>
			<InspectorPanel roomId={roomId} />
		</Suspense>
	);
}

export function AppShell() {
	const activeRoomId = useActiveRoomId();
	const activeRoomIdRef = useRef(activeRoomId);
	activeRoomIdRef.current = activeRoomId;

	useEffect(() => {
		let cancelled = false;
		void connectSession()
			.then(async () => {
				if (cancelled) {
					return;
				}
				await syncRoomsFromRelay();
				const targetRoomId = activeRoomIdRef.current;
				if (cancelled || !targetRoomId) {
					return;
				}
				const state = roomStore.state;
				const room = state.rooms.find((item) => item.id === targetRoomId);
				if (
					room &&
					!room.bannedClientIds.includes(sessionStore.state.clientId) &&
					(room.visibility === "public" ||
						state.joinedRoomIds.includes(room.id))
				) {
					await joinRoomByIdWithRelay(room.id);
				}
			})
			.catch(() => {
				// Keep local/offline fallback state usable when relay server is unreachable.
			});
		return () => {
			cancelled = true;
		};
	}, []);
	const isRoomsPanelOpen = useSelector(
		workspaceUiStore,
		(state) => state.isRoomsPanelOpen,
	);
	const rightPanel = useSelector(workspaceUiStore, (state) => state.rightPanel);
	const isSearchPanelOpen = useSelector(
		workspaceUiStore,
		(state) => state.isSearchPanelOpen,
	);
	// Narrow selectors: AppShell must not re-render on message/member changes.
	const hasActiveRoom = useSelector(roomStore, (state) =>
		activeRoomId ? state.rooms.some((item) => item.id === activeRoomId) : false,
	);
	const isRoomPrivateAndLocked = useSelector(roomStore, (state) => {
		if (!activeRoomId) {
			return false;
		}
		const room = state.rooms.find((item) => item.id === activeRoomId);
		return (
			room?.visibility === "private" && !state.joinedRoomIds.includes(room.id)
		);
	});

	const activeRightView = isSearchPanelOpen
		? "search"
		: rightPanel === "inspector"
			? "inspector"
			: null;
	const showRightPanel =
		hasActiveRoom && !isRoomPrivateAndLocked && activeRightView !== null;
	// The lobby is the room browser, so the sidebar only exists inside a room.
	const showRoomsSidebar = hasActiveRoom && isRoomsPanelOpen;
	const panelLayoutKey = `${showRoomsSidebar ? "left" : "no-left"}-${showRightPanel ? "right" : "no-right"}`;
	const membersPanel =
		activeRoomId && !isRoomPrivateAndLocked ? (
			<OnlineMembersPanel
				roomId={activeRoomId}
				embedded
				onSystemNotice={appendRoomNotice}
			/>
		) : null;

	return (
		<div className="relative h-screen h-dvh w-screen overflow-hidden bg-background text-foreground">
			{!hasActiveRoom ? (
				<main className="flex h-full min-w-0 flex-col bg-surface-1">
					<Outlet />
				</main>
			) : (
				<ResizablePanels
					key={panelLayoutKey}
					label="Uygulama düzeni"
					className="h-full w-full"
				>
					{showRoomsSidebar ? (
						<ResizablePanel
							id="rooms-sidebar"
							label="Oda ve üyeler"
							defaultSize={312}
							minSize={216}
							maxSize={420}
							collapsible
						>
							<RoomSidebar
								membersPanel={membersPanel}
								onDestroyRoom={destroyRoomCascade}
								onRoomSystemNotice={appendRoomNotice}
							/>
						</ResizablePanel>
					) : null}

					<ResizablePanel
						id="workspace-main"
						label="Sohbet alanı"
						defaultSize={800}
						minSize={360}
					>
						<main className="flex h-full min-w-0 flex-col bg-surface-1">
							<Outlet />
						</main>
					</ResizablePanel>

					{showRightPanel && activeRoomId ? (
						<ResizablePanel
							id="right-panel"
							label={
								activeRightView === "search" ? "Arama sonuçları" : "İnceleyici"
							}
							defaultSize={312}
							minSize={248}
							maxSize={560}
							collapsible
						>
							<ContextualPanel mode={activeRightView} roomId={activeRoomId} />
						</ResizablePanel>
					) : null}
				</ResizablePanels>
			)}

			<CreateRoomDialog />
			<JoinRoomDialog />
			<ProfileDrawer />
			<SecurityCenterDrawer
				onKeyExchangeMethodConfirmed={(roomId, method) =>
					appendRoomNotice(
						roomId,
						`Anahtar değişimi yöntemi ${KEY_EXCHANGE_SPECS[method].label} olarak güncellendi.`,
						"info",
					)
				}
			/>
		</div>
	);
}
