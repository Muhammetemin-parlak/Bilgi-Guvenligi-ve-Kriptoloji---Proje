import type { RoomPreviewResult } from "@kripto/protocol";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { Lock, RefreshCw, Shield, UserMinus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { preloadInspectorPanel } from "@/app/inspector-loader";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import { ChatWorkspace } from "@/features/chat";
import {
	clearKickedRoom,
	clearTerminatedRoom,
	RoomJoinGate,
	RoomTerminatedView,
	roomStore,
	useRoom,
} from "@/features/rooms";
import { connectTransportOnly, sessionStore } from "@/features/session";
import { getRelayAdapter } from "@/transport";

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

function RoomLoadingView({ label }: { label: string }) {
	return (
		<div className="flex flex-1 items-center justify-center p-6 sm:p-8">
			<div className="w-full max-w-lg rounded-2xl border border-border bg-surface-1 p-6 shadow-sm">
				<Skeleton lines={4} avatar label={label} />
			</div>
		</div>
	);
}

interface PreviewState {
	roomId: string;
	status: "loading" | "ready" | "error";
	data?: RoomPreviewResult;
	error?: string;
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
	const kickedRoom = useSelector(
		roomStore,
		(state) => state.kickedRoomsById[roomId],
	);
	const isJoined = useSelector(roomStore, (state) =>
		state.joinedRoomIds.includes(roomId),
	);
	const isSyncingRooms = useSelector(
		roomStore,
		(state) => state.isSyncingRooms,
	);
	const hasSyncedRooms = useSelector(
		roomStore,
		(state) => state.hasSyncedRooms,
	);
	const relaySyncedRoomId = useSelector(
		roomStore,
		(state) => state.relaySyncedRoomId,
	);
	const clientId = useSelector(sessionStore, (state) => state.clientId);
	const sessionStatus = useSelector(sessionStore, (state) => state.status);
	const isBanned = Boolean(room?.bannedClientIds?.includes(clientId));

	const [codeOverride, setCodeOverride] = useState<{
		roomId: string;
		code: string;
	} | null>(null);
	const previewCode =
		codeOverride?.roomId === roomId ? codeOverride.code : (code ?? "");
	const [previewState, setPreviewState] = useState<PreviewState>({
		roomId,
		status: "loading",
	});

	const loadPreview = useCallback(
		(targetRoomId: string, joinCode: string, isCancelled?: () => boolean) => {
			// Keep previous preview data for the same room during live 6-digit code
			// checks so the invite form does not unmount while typing.
			setPreviewState((prev) => ({
				roomId: targetRoomId,
				status: "loading",
				...(prev.roomId === targetRoomId && prev.data
					? { data: prev.data }
					: {}),
			}));

			void getRelayAdapter()
				.previewRoom(targetRoomId, joinCode.trim() || null)
				.then((data) => {
					if (isCancelled?.()) {
						return;
					}
					setPreviewState({ roomId: targetRoomId, status: "ready", data });
				})
				.catch((error: unknown) => {
					if (isCancelled?.()) {
						return;
					}
					setPreviewState({
						roomId: targetRoomId,
						status: "error",
						error:
							error instanceof Error
								? error.message
								: "Oda daveti kontrol edilemedi.",
					});
				});
		},
		[],
	);

	// Fetch safe room invite metadata whenever visiting a room link not yet joined in this tab.
	useEffect(() => {
		if (isJoined || isBanned || kickedRoom || sessionStatus !== "connected") {
			return;
		}
		let cancelled = false;
		loadPreview(roomId, previewCode, () => cancelled);
		return () => {
			cancelled = true;
		};
	}, [
		isBanned,
		isJoined,
		kickedRoom,
		loadPreview,
		previewCode,
		roomId,
		sessionStatus,
	]);

	const isMountedRef = useRef(true);
	useEffect(() => {
		isMountedRef.current = true;
		return () => {
			isMountedRef.current = false;
		};
	}, []);

	const goToRooms = () => void navigate({ to: "/rooms" });

	function handleRetryConnection() {
		void connectTransportOnly()
			.then(() => {
				if (!isMountedRef.current) {
					return;
				}
				loadPreview(roomId, previewCode, () => !isMountedRef.current);
			})
			.catch(() => {
				// sessionStore error status renders the retry prompt again.
			});
	}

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

	if (kickedRoom) {
		return (
			<RoomNotice
				icon={<UserMinus className="h-6 w-6 text-destructive" />}
				title="Bu odadan atıldınız"
				description="Oda kurucusu sizi bu odadan çıkardı."
				label="Odadan atıldınız"
				action={
					<Button
						type="button"
						variant="primary"
						onClick={() => {
							clearKickedRoom(roomId);
							goToRooms();
						}}
					>
						<span>Odalara Dön</span>
					</Button>
				}
			/>
		);
	}

	if (isJoined) {
		const isSynchronizingJoinedRoom =
			sessionStatus === "disconnected" ||
			sessionStatus === "connecting" ||
			sessionStatus === "handshaking" ||
			isSyncingRooms ||
			!hasSyncedRooms ||
			relaySyncedRoomId !== roomId;

		if (!room && isSynchronizingJoinedRoom) {
			return <RoomLoadingView label="Oda yükleniyor..." />;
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

		return (
			<ChatWorkspace
				roomId={roomId}
				onPreloadInspector={preloadInspectorPanel}
			/>
		);
	}

	const isCurrentRoomPreview = previewState.roomId === roomId;
	if (
		sessionStatus === "error" ||
		(isCurrentRoomPreview && previewState.status === "error")
	) {
		return (
			<RoomNotice
				icon={<Shield className="h-6 w-6 text-destructive" />}
				title="Sunucuya bağlanılamadı"
				description={
					(isCurrentRoomPreview && previewState.error) ||
					"Aktarım sunucusuna şu anda erişilemiyor. Bağlantıyı tekrar deneyebilirsiniz."
				}
				label="Bağlantı hatası"
				action={
					<div className="flex flex-wrap items-center justify-center gap-2.5">
						<Button
							type="button"
							variant="primary"
							onClick={handleRetryConnection}
						>
							<RefreshCw className="h-4 w-4" aria-hidden="true" />
							<span>Tekrar Dene</span>
						</Button>
						<Button type="button" variant="secondary" onClick={goToRooms}>
							<span>Odalara Dön</span>
						</Button>
					</div>
				}
			/>
		);
	}

	if (
		sessionStatus !== "connected" ||
		!isCurrentRoomPreview ||
		(!previewState.data && previewState.status === "loading")
	) {
		return <RoomLoadingView label="Oda daveti kontrol ediliyor..." />;
	}

	const preview = previewState.data;
	if (!preview?.exists) {
		return (
			<RoomNotice
				icon={<Shield className="h-6 w-6 text-muted-foreground" />}
				title="Oda bulunamadı"
				description="Bu oda artık mevcut değil veya süresi dolmuş olabilir."
				label="Oda bulunamadı"
				action={
					<Button type="button" variant="primary" onClick={goToRooms}>
						<span>Odalara Dön</span>
					</Button>
				}
			/>
		);
	}

	if (preview.banned) {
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

	return (
		<RoomJoinGate
			key={roomId}
			roomId={roomId}
			preview={preview}
			initialCode={code}
			isCheckingCode={isCurrentRoomPreview && previewState.status === "loading"}
			onCodeChange={(nextCode) => setCodeOverride({ roomId, code: nextCode })}
		/>
	);
}
