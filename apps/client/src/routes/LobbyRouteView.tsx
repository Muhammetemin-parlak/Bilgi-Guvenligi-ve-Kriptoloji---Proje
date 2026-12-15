import { useSelector } from "@tanstack/react-store";
import {
	ChevronDown,
	Hash,
	KeyRound,
	Plus,
	ShieldCheck,
	UserRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
	setCreateRoomOpen,
	setJoinByCodeOpen,
	setProfileOpen,
	setRoomFilterQuery,
	setSecurityCenterOpen,
	workspaceUiStore,
} from "@/app/workspace-ui-store";
import CursorGrid from "@/components/effects/CursorGrid";
import {
	Avatar,
	Button,
	EmptyState,
	Popover,
	PopoverContent,
	PopoverTrigger,
	SearchField,
} from "@/components/ui";
import { resetRoomHistoryLoaded } from "@/features/chat";
import {
	joinRoomByIdWithRelay,
	leaveAllRooms,
	RoomCard,
	roomStore,
	selectLobbyRooms,
} from "@/features/rooms";
import { sessionStore } from "@/features/session";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { PAGE_CONTAINER } from "@/lib/layout";

export function LobbyRouteView() {
	const clientId = useSelector(sessionStore, (state) => state.clientId);
	const displayName = useSelector(sessionStore, (state) => state.displayName);
	const avatarUrl = useSelector(sessionStore, (state) => state.avatarUrl);
	const method = useSelector(sessionStore, (state) => state.method);
	const rooms = useSelector(roomStore, (state) => state.rooms);
	const joinedRoomIds = useSelector(roomStore, (state) => state.joinedRoomIds);
	const searchQuery = useSelector(
		workspaceUiStore,
		(state) => state.roomFilterQuery,
	);
	const [profileMenuOpen, setProfileMenuOpen] = useState(false);

	// Enforce single-room rule: visiting the lobby leaves any connected room.
	useEffect(() => {
		if (roomStore.state.joinedRoomIds.length > 0) {
			leaveAllRooms();
			resetRoomHistoryLoaded();
		}
	}, []);

	// Private rooms appear only after joining or if created by this client;
	// joined rooms sort first.
	const visibleRooms = useMemo(
		() => selectLobbyRooms(rooms, joinedRoomIds, searchQuery, clientId),
		[rooms, joinedRoomIds, searchQuery, clientId],
	);

	const hasQuery = searchQuery.trim().length > 0;

	function openProfile() {
		setProfileMenuOpen(false);
		setProfileOpen(true);
	}

	function openSecurityCenter() {
		setProfileMenuOpen(false);
		setSecurityCenterOpen(true);
	}

	return (
		<div className="relative isolate flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[min(38vh,360px)] min-h-[220px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent_100%)]"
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

			<div className={`${PAGE_CONTAINER} relative z-10 pb-10`}>
				<header className="flex items-center justify-between gap-4 pt-6 sm:pt-8">
					<div>
						<h1 className="text-3xl font-semibold tracking-tight text-foreground">
							Lobi
						</h1>
						<p className="mt-1 text-sm text-muted-foreground">
							Aktif odalara katılın veya yeni bir oda oluşturun.
						</p>
					</div>

					<Popover open={profileMenuOpen} onOpenChange={setProfileMenuOpen}>
						<PopoverTrigger asChild>
							<button
								type="button"
								aria-label="Profil ve güvenlik seçenekleri"
								className="group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-full border border-border bg-surface-1 p-1 pr-3 text-left transition-colors hover:border-border/80 hover:bg-surface-3/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
							>
								<Avatar
									name={displayName}
									src={avatarUrl || undefined}
									size="md"
								/>
								<span className="grid min-w-0 leading-none">
									<span className="truncate text-sm font-semibold text-foreground">
										{displayName}
									</span>
									<span className="mt-0.5 truncate text-[13px] text-muted-foreground">
										{KEY_EXCHANGE_SPECS[method].shortLabel}
									</span>
								</span>
								<ChevronDown
									className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
									aria-hidden="true"
								/>
							</button>
						</PopoverTrigger>
						<PopoverContent
							align="end"
							className="w-52"
							style={{ padding: "0.375rem" }}
						>
							<div className="space-y-0.5">
								<button
									type="button"
									onClick={openProfile}
									className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-foreground transition-colors hover:bg-surface-4"
								>
									<UserRound
										className="h-4 w-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<span>Profili düzenle</span>
								</button>
								<button
									type="button"
									onClick={openSecurityCenter}
									className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-foreground transition-colors hover:bg-surface-4"
								>
									<ShieldCheck
										className="h-4 w-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<span>Güvenlik Merkezi</span>
								</button>
							</div>
						</PopoverContent>
					</Popover>
				</header>

				<div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
					<div className="w-full sm:w-80 [&_label]:sr-only">
						<SearchField
							label="Oda ara"
							value={searchQuery}
							onValueChange={setRoomFilterQuery}
							placeholder="Oda ara"
						/>
					</div>
					<div className="grid grid-cols-2 gap-2 sm:flex">
						<Button
							type="button"
							variant="primary"
							onClick={() => setCreateRoomOpen(true)}
						>
							<Plus className="h-4 w-4" aria-hidden="true" />
							<span>Oda oluştur</span>
						</Button>
						<Button
							type="button"
							variant="secondary"
							onClick={() => setJoinByCodeOpen(true)}
						>
							<KeyRound className="h-4 w-4" aria-hidden="true" />
							<span>Kodla gir</span>
						</Button>
					</div>
				</div>

				{visibleRooms.length === 0 ? (
					<div className="mt-6 rounded-xl border border-dashed border-border bg-surface-2/30">
						<EmptyState
							icon={<Hash className="h-5 w-5" aria-hidden="true" />}
							title={hasQuery ? "Eşleşen oda yok" : "Lobide henüz oda yok"}
							description={
								hasQuery
									? "Aramanı değiştir veya yeni bir oda oluştur."
									: "İlk odayı oluştur ya da katılım koduyla özel bir odaya gir."
							}
							action={
								hasQuery ? (
									<Button
										type="button"
										variant="secondary"
										size="sm"
										onClick={() => setRoomFilterQuery("")}
									>
										<span>Aramayı temizle</span>
									</Button>
								) : (
									<>
										<Button
											type="button"
											variant="primary"
											size="sm"
											onClick={() => setCreateRoomOpen(true)}
										>
											<Plus className="h-4 w-4" aria-hidden="true" />
											<span>Oda oluştur</span>
										</Button>
										<Button
											type="button"
											variant="secondary"
											size="sm"
											onClick={() => setJoinByCodeOpen(true)}
										>
											<KeyRound className="h-4 w-4" aria-hidden="true" />
											<span>Kodla gir</span>
										</Button>
									</>
								)
							}
						/>
					</div>
				) : (
					<section
						aria-label="Odalar"
						className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
					>
						{visibleRooms.map((room) => (
							<RoomCard
								key={room.id}
								room={room}
								isJoined={joinedRoomIds.includes(room.id)}
								onJoin={joinRoomByIdWithRelay}
							/>
						))}
					</section>
				)}
			</div>
		</div>
	);
}
