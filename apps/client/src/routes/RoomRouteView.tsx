import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { KeyRound, Lock, Shield } from "lucide-react";
import { useEffect } from "react";
import { openJoinDialogForRoom } from "@/app/workspace-ui-store";
import { Button, EmptyState } from "@/components/ui";
import { ChatWorkspace } from "@/features/chat";
import {
	clearTerminatedRoom,
	joinRoomById,
	joinRoomByIdWithRelay,
	RoomTerminatedView,
	roomStore,
	useRoom,
} from "@/features/rooms";
import { sessionStore } from "@/features/session";

const roomRouteApi = getRouteApi("/workspace/rooms/$roomId");

interface RoomNoticeProps {
	icon: React.ReactNode;
	title: string;
	description: string;
	label: string;
	action: React.ReactNode;
}

function RoomNotice({
	icon,
	title,
	description,
	label,
	action,
}: RoomNoticeProps) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center p-8">
			<EmptyState
				icon={icon}
				title={title}
				description={description}
				label={label}
				action={action}
			/>
		</div>
	);
}

export function RoomRouteView() {
	const { roomId } = roomRouteApi.useParams();
	const { code } = roomRouteApi.useSearch();
	const navigate = roomRouteApi.useNavigate();
	const room = useRoom(roomId);
	const terminatedRoom = useSelector(
		roomStore,
		(state) => state.terminatedRoomsById[roomId],
	);
	const isJoined = useSelector(roomStore, (state) =>
		state.joinedRoomIds.includes(roomId),
	);
	const clientId = useSelector(sessionStore, (state) => state.clientId);
	const sessionStatus = useSelector(sessionStore, (state) => state.status);
	const isBanned = Boolean(room?.bannedClientIds?.includes(clientId));
	const isPrivateRoom = room?.visibility === "private";

	// Auto-join private rooms via invite link (?code=...) and public rooms opened directly by URL.
	useEffect(() => {
		if (!room || isBanned) {
			return;
		}
		if (isPrivateRoom) {
			if (code && !isJoined) {
				if (sessionStatus === "connected") {
					void joinRoomByIdWithRelay(roomId, code);
				} else {
					joinRoomById(roomId, code);
				}
			}
			return;
		}
		if (!isJoined) {
			joinRoomById(roomId);
		}
	}, [code, isPrivateRoom, isJoined, isBanned, room, roomId, sessionStatus]);

	const goToRooms = () => void navigate({ to: "/rooms" });

	if (!room && terminatedRoom) {
		return (
			<RoomTerminatedView
				roomName={terminatedRoom.roomName}
				reason={terminatedRoom.reason}
				terminatedAt={terminatedRoom.terminatedAt}
				onReturnToRooms={() => {
					clearTerminatedRoom(roomId);
					goToRooms();
				}}
			/>
		);
	}

	if (!room) {
		return (
			<RoomNotice
				icon={<Shield className="h-6 w-6 text-muted-foreground" />}
				title="Oda bulunamadı"
				description="Bu oda artık mevcut değil veya oturum yenilenmiş olabilir."
				label="Oda bulunamadı"
				action={
					<Button type="button" variant="primary" onClick={goToRooms}>
						<span>Odalara Dön</span>
					</Button>
				}
			/>
		);
	}

	if (isBanned) {
		return (
			<RoomNotice
				icon={<Lock className="h-6 w-6 text-destructive" />}
				title="Bu odadan yasaklandınız"
				description="Oda kurucusu bu odaya erişiminizi engelledi."
				label="Yasaklı oda"
				action={
					<Button type="button" variant="primary" onClick={goToRooms}>
						<span>Odalara Dön</span>
					</Button>
				}
			/>
		);
	}

	if (isPrivateRoom && !isJoined) {
		return (
			<RoomNotice
				icon={<Lock className="h-6 w-6 text-warning" />}
				title={`${room.name} odası kilitli`}
				description="Mesajları görüntülemek ve dosya paylaşmak için 6 haneli katılım kodunu doğrulayın."
				label="Kilitli özel oda"
				action={
					<Button
						type="button"
						variant="primary"
						onClick={() => openJoinDialogForRoom(room.id)}
					>
						<KeyRound className="h-4 w-4" />
						<span>Katılım Kodunu Gir</span>
					</Button>
				}
			/>
		);
	}

	return <ChatWorkspace roomId={roomId} />;
}
