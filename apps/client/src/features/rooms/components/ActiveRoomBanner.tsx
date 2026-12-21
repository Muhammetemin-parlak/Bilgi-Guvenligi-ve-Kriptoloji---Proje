import { useSelector } from "@tanstack/react-store";
import {
	ChevronDown,
	LogOut,
	Plus,
	Settings,
	Trash2,
	UserPlus,
} from "lucide-react";
import { useRef, useState } from "react";
import { setCreateRoomOpen } from "@/app/workspace-ui-store";
import {
	ActionMenu,
	ActionMenuCopyItem,
	ActionMenuDivider,
	ActionMenuItem,
} from "@/components/ActionMenu";
import { Button, useCopyFeedback } from "@/components/ui";
import { isCurrentUserRoomFounder, sessionStore } from "@/features/session";
import { useDismissibleLayer } from "@/hooks";
import { cn } from "@/lib/utils";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import type {
	RoomBannerPreset,
	RoomSummary,
	SystemMessageTone,
} from "@/types/domain";
import { RoomDestroyDialog } from "../dialogs/RoomDestroyDialog";
import { RoomInviteDialog } from "../dialogs/RoomInviteDialog";
import { RoomManageDialog } from "../dialogs/RoomManageDialog";
import { BANNER_GRADIENTS, getDefaultBanner } from "../lib/room-presets";
import { destroyRoom } from "../store/room-store";

export interface ActiveRoomBannerProps {
	room: RoomSummary;
	onLeave: () => void;
	onDestroyRoom?: (roomId: string) => void;
	onRoomSystemNotice?: (
		roomId: string,
		text: string,
		tone?: SystemMessageTone,
	) => void;
}

export function ActiveRoomBanner({
	room,
	onLeave,
	onDestroyRoom,
	onRoomSystemNotice,
}: ActiveRoomBannerProps) {
	const [menuOpen, setMenuOpen] = useState(false);
	const [inviteOpen, setInviteOpen] = useState(false);
	const [manageOpen, setManageOpen] = useState(false);
	const [destroyOpen, setDestroyOpen] = useState(false);
	const { state: copyState, copy } = useCopyFeedback(1500);
	const codeCopied = copyState === "copied";
	const menuContainerRef = useRef<HTMLDivElement | null>(null);
	const clientId = useSelector(sessionStore, (state) => state.clientId);
	const isFounder = isCurrentUserRoomFounder(room, clientId);

	const isPrivate = room.visibility === "private";
	const hasBannerImage = Boolean(room.bannerImageUrl);
	const bannerPreset: RoomBannerPreset =
		room.banner ?? getDefaultBanner(room.mode);

	useDismissibleLayer({
		open: menuOpen,
		onClose: () => setMenuOpen(false),
		refs: [menuContainerRef],
	});

	function handleConfirmDestroy() {
		if (onDestroyRoom) {
			onDestroyRoom(room.id);
		} else {
			destroyRoom(room.id);
		}
		setDestroyOpen(false);
	}

	return (
		<>
			<section className="shrink-0 border-b border-border bg-surface-1">
				<div
					className={cn(
						"relative flex h-40 flex-col justify-between bg-linear-to-br px-2 py-2.5",
						!hasBannerImage && BANNER_GRADIENTS[bannerPreset],
					)}
				>
					{room.bannerImageUrl ? (
						<>
							<img
								src={resolveRelayAssetUrl(room.bannerImageUrl)}
								alt=""
								aria-hidden="true"
								className="pointer-events-none absolute inset-0 h-full w-full object-cover"
							/>
							<div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-black/35 to-black/65" />
						</>
					) : null}

					<div className="relative z-10 flex items-center justify-between gap-2">
						<div ref={menuContainerRef} className="relative min-w-0">
							<button
								type="button"
								onClick={() => setMenuOpen((prev) => !prev)}
								aria-expanded={menuOpen}
								aria-haspopup="menu"
								className={cn(
									"flex max-w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
									hasBannerImage
										? "text-white hover:bg-black/35"
										: "hover:bg-surface-1/60",
								)}
							>
								<span
									className={cn(
										"truncate text-base font-semibold",
										hasBannerImage ? "text-white" : "text-foreground",
									)}
								>
									{room.name}
								</span>
								<ChevronDown
									className={cn(
										"h-4 w-4 shrink-0 transition-transform duration-150",
										hasBannerImage ? "text-white/90" : "text-foreground/80",
										menuOpen && "rotate-180",
									)}
								/>
							</button>

							{menuOpen ? (
								<ActionMenu
									ariaLabel={`${room.name} oda menüsü`}
									className="absolute top-full left-0 z-30 mt-1.5 w-56"
								>
									<ActionMenuItem
										icon={
											<Settings className="h-4 w-4 text-muted-foreground" />
										}
										label="Oda Ayarları"
										onClick={() => {
											setMenuOpen(false);
											setManageOpen(true);
										}}
									/>

									{isPrivate && room.joinCode ? (
										<ActionMenuCopyItem
											copied={codeCopied}
											label="Katılım Kodunu Kopyala"
											copiedLabel="Kod Kopyalandı"
											onClick={() => {
												if (room.joinCode) {
													void copy(room.joinCode);
												}
											}}
										/>
									) : null}

									<ActionMenuItem
										icon={<Plus className="h-4 w-4 text-muted-foreground" />}
										label="Yeni Oda Oluştur"
										onClick={() => {
											setMenuOpen(false);
											setCreateRoomOpen(true);
										}}
									/>

									<ActionMenuDivider />

									{isFounder ? (
										<ActionMenuItem
											tone="destructive"
											icon={<Trash2 className="h-4 w-4" />}
											label="Odayı Sonlandır"
											onClick={() => {
												setMenuOpen(false);
												setDestroyOpen(true);
											}}
										/>
									) : null}

									<ActionMenuItem
										tone="destructive"
										icon={<LogOut className="h-4 w-4" />}
										label="Odadan Ayrıl"
										onClick={() => {
											setMenuOpen(false);
											onLeave();
										}}
									/>
								</ActionMenu>
							) : null}
						</div>

						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => setInviteOpen(true)}
							aria-label="Odaya davet et"
							title="Odaya davet et"
							className={cn(
								"shrink-0",
								hasBannerImage
									? "text-white/90 hover:bg-black/35 hover:text-white"
									: "text-foreground/85 hover:bg-surface-1/60 hover:text-foreground",
							)}
						>
							<UserPlus className="h-4 w-4" />
						</Button>
					</div>
				</div>
			</section>

			<RoomInviteDialog
				open={inviteOpen}
				onOpenChange={setInviteOpen}
				room={room}
			/>

			<RoomManageDialog
				open={manageOpen}
				onOpenChange={setManageOpen}
				room={room}
				isFounder={isFounder}
				onSystemNotice={onRoomSystemNotice}
				onRequestDestroy={() => {
					setManageOpen(false);
					setDestroyOpen(true);
				}}
			/>

			<RoomDestroyDialog
				open={destroyOpen}
				onOpenChange={setDestroyOpen}
				roomName={room.name}
				onConfirmDestroy={handleConfirmDestroy}
			/>
		</>
	);
}
