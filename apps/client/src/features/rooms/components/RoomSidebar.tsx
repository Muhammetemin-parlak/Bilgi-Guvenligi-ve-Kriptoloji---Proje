import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import type { ReactNode } from "react";
import {
	setProfileOpen,
	setSecurityCenterOpen,
} from "@/app/workspace-ui-store";
import { SecurityModeBadge } from "@/components/SecurityModeBadge";
import { resetRoomHistoryLoaded } from "@/features/chat";
import { SidebarUserCard, sessionStore } from "@/features/session";
import { useActiveRoomId } from "@/hooks";
import { cn } from "@/lib/utils";
import type { SystemMessageTone } from "@/types/domain";
import { useRoom } from "../hooks/useRoom";
import { leaveRoom, roomStore } from "../store/room-store";
import { ActiveRoomBanner } from "./ActiveRoomBanner";
import { RoomJoinCodeBar } from "./RoomJoinCodeList";
import { RoomVisibilityBadge } from "./RoomVisibilityBadge";

export interface RoomSidebarProps {
	className?: string;
	membersPanel?: ReactNode;
	onDestroyRoom?: (roomId: string) => void;
	onSelectRoom?: (roomId: string) => void;
	onRoomSystemNotice?: (
		roomId: string,
		text: string,
		tone?: SystemMessageTone,
	) => void;
}

export function RoomSidebar({
	className,
	membersPanel,
	onDestroyRoom,
	onRoomSystemNotice,
}: RoomSidebarProps) {
	const joinedRoomIds = useSelector(roomStore, (state) => state.joinedRoomIds);
	const displayName = useSelector(sessionStore, (state) => state.displayName);
	const avatarUrl = useSelector(sessionStore, (state) => state.avatarUrl);
	const method = useSelector(sessionStore, (state) => state.method);

	const navigate = useNavigate();
	const activeRoomId = useActiveRoomId();
	const activeRoom = useRoom(activeRoomId);
	const canLeaveActiveRoom =
		Boolean(activeRoom) && joinedRoomIds.includes(activeRoomId as string);

	async function handleLeaveActiveRoom() {
		if (!activeRoomId) return;
		leaveRoom(activeRoomId);
		resetRoomHistoryLoaded(activeRoomId);
		await navigate({ to: "/rooms" });
	}

	return (
		<aside
			className={cn(
				"relative flex h-full w-full flex-col bg-surface-1",
				className,
			)}
		>
			{activeRoom && canLeaveActiveRoom ? (
				<ActiveRoomBanner
					room={activeRoom}
					onLeave={() => void handleLeaveActiveRoom()}
					onDestroyRoom={onDestroyRoom}
					onRoomSystemNotice={onRoomSystemNotice}
				/>
			) : null}

			{activeRoom ? (
				<section
					aria-label="Oda bilgileri"
					className="shrink-0 space-y-3 border-b border-border px-4 py-3"
				>
					{activeRoom.description ? (
						<p className="text-sm leading-relaxed text-muted-foreground">
							{activeRoom.description}
						</p>
					) : null}

					<div className="flex flex-wrap items-center gap-1.5">
						<SecurityModeBadge mode={activeRoom.mode} size="md" />
						<RoomVisibilityBadge visibility={activeRoom.visibility} size="md" />
					</div>

					{activeRoom.joinCode ? (
						<RoomJoinCodeBar code={activeRoom.joinCode} />
					) : null}
				</section>
			) : null}

			<div className="flex min-h-0 flex-1 flex-col">{membersPanel}</div>

			<SidebarUserCard
				displayName={displayName}
				avatarUrl={avatarUrl}
				method={method}
				onOpenProfile={() => setProfileOpen(true)}
				onOpenSecurityCenter={() => setSecurityCenterOpen(true)}
			/>
		</aside>
	);
}
