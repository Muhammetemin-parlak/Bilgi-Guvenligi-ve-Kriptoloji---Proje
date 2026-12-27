import { useSelector } from "@tanstack/react-store";
import {
	Ban,
	Crown,
	MessageSquare,
	MoreVertical,
	User,
	UserMinus,
	Users,
} from "lucide-react";
import { useRef, useState } from "react";
import {
	ActionMenu,
	ActionMenuCopyItem,
	ActionMenuDivider,
	ActionMenuItem,
} from "@/components/ActionMenu";
import { ConfirmDangerDialog } from "@/components/ConfirmDangerDialog";
import {
	Avatar,
	Badge,
	EmptyState,
	ScrollArea,
	useCopyFeedback,
} from "@/components/ui";
import {
	banRoomMember,
	kickRoomMember,
	RoomJoinCodeBar,
	useRoom,
	useRoomMembers,
} from "@/features/rooms";
import {
	isCurrentUserRoomFounder,
	isMemberRoomFounder,
	isSelfClientId,
	sessionStore,
} from "@/features/session";
import { useDismissibleLayer } from "@/hooks";
import { cn } from "@/lib/utils";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import type { RoomMember, SystemMessageTone } from "@/types/domain";
import { MemberProfileDialog } from "./MemberProfileDialog";

export interface OnlineMembersPanelProps {
	roomId: string;
	className?: string;
	embedded?: boolean;
	onSystemNotice?: (
		roomId: string,
		text: string,
		tone?: SystemMessageTone,
	) => void;
}

export function OnlineMembersPanel({
	roomId,
	className,
	embedded = false,
	onSystemNotice,
}: OnlineMembersPanelProps) {
	const room = useRoom(roomId);
	const presentedMembers = useRoomMembers(roomId);
	const members = presentedMembers;
	const currentClientId = useSelector(sessionStore, (state) => state.clientId);
	const isCurrentUserFounder = Boolean(
		room && isCurrentUserRoomFounder(room, currentClientId),
	);

	const [openMenuId, setOpenMenuId] = useState<string | null>(null);
	const {
		state: copyState,
		activeKey: copiedKey,
		copy,
	} = useCopyFeedback(1500);
	const [selectedMember, setSelectedMember] = useState<RoomMember | null>(null);
	const [memberToBan, setMemberToBan] = useState<RoomMember | null>(null);
	const listRef = useRef<HTMLUListElement | null>(null);

	useDismissibleLayer({
		open: openMenuId !== null,
		onClose: () => setOpenMenuId(null),
		refs: [listRef],
	});

	return (
		<aside
			className={cn(
				"flex min-h-0 w-full flex-col bg-surface-1",
				embedded ? "flex-1" : "h-full",
				className,
			)}
		>
			<div
				className={cn(
					"flex shrink-0 items-center gap-2",
					embedded ? "px-4 pt-3 pb-1.5" : "h-14 border-b border-border px-3",
				)}
			>
				<Users className="h-4 w-4 text-muted-foreground" />
				<h2
					className={cn(
						"font-semibold text-foreground",
						embedded ? "text-sm" : "text-base",
					)}
				>
					Çevrimiçi
				</h2>
				<Badge size="md" pill>
					{members.length}
				</Badge>
			</div>

			{!embedded && room?.visibility === "private" && room.joinCode ? (
				<div className="border-b border-border p-3">
					<RoomJoinCodeBar code={room.joinCode} />
				</div>
			) : null}

			<ScrollArea
				className="min-h-0 flex-1"
				viewportClassName={embedded ? "px-2 py-2 pb-24" : "p-3"}
				fade={embedded ? 24 : undefined}
				label="Üyeler"
			>
				{presentedMembers.length === 0 ? (
					<EmptyState
						icon={<Users className="h-5 w-5" />}
						title="Çevrimiçi kullanıcı yok"
						description="Bu odaya başka katılımcılar bağlandığında burada listelenir."
						label="Boş üye listesi"
					/>
				) : (
					<ul ref={listRef} className="space-y-1.5">
						{presentedMembers.map((member) => {
							const isMenuOpen = openMenuId === member.clientId;
							const isCopied =
								copyState === "copied" && copiedKey === member.clientId;

							return (
								<li
									key={member.clientId}
									data-dm-slot={member.clientId}
									className="group relative flex items-center justify-between gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-surface-3"
								>
									<div className="flex min-w-0 items-center gap-2.5">
										<Avatar
											name={member.name}
											src={resolveRelayAssetUrl(member.avatarUrl)}
											size="sm"
											status={member.online ? "online" : "offline"}
										/>
										<p className="min-w-0 truncate text-sm font-medium text-foreground">
											{member.name}
										</p>
										{room &&
										isMemberRoomFounder(
											room,
											member.clientId,
											currentClientId,
										) ? (
											<span
												title="Oda Kurucusu"
												className="inline-flex shrink-0 text-warning"
											>
												<Crown className="h-3.5 w-3.5" aria-hidden="true" />
											</span>
										) : null}
									</div>

									<div className="flex shrink-0 items-center gap-1">
										<button
											type="button"
											onClick={() =>
												setOpenMenuId((prev) =>
													prev === member.clientId ? null : member.clientId,
												)
											}
											aria-label={`${member.name} işlemleri`}
											aria-expanded={isMenuOpen}
											aria-haspopup="menu"
											title="Üye işlemleri"
											className={cn(
												"flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-surface-4 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
												isMenuOpen
													? "opacity-100"
													: "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
											)}
										>
											<MoreVertical className="h-4 w-4" />
										</button>
									</div>

									{isMenuOpen ? (
										<ActionMenu
											ariaLabel={`${member.name} menüsü`}
											className="absolute top-full right-1 z-30 mt-1 w-52"
										>
											<ActionMenuItem
												icon={
													<User className="h-4 w-4 text-muted-foreground" />
												}
												label="Profili İncele"
												onClick={() => {
													setOpenMenuId(null);
													setSelectedMember(member);
												}}
											/>

											<ActionMenuCopyItem
												copied={isCopied}
												label="Adı Kopyala"
												copiedLabel="Ad Kopyalandı"
												onClick={() => {
													void copy(member.name, member.clientId);
												}}
											/>

											<ActionMenuItem
												disabled
												icon={<MessageSquare className="h-4 w-4" />}
												label="Direkt Mesaj (Yakında)"
											/>

											{isCurrentUserFounder &&
											!isSelfClientId(member.clientId, currentClientId) ? (
												<>
													<ActionMenuDivider />
													<ActionMenuItem
														icon={
															<UserMinus className="h-4 w-4 text-warning" />
														}
														label="Odadan At"
														onClick={() => {
															setOpenMenuId(null);
															kickRoomMember(roomId, member.clientId);
															onSystemNotice?.(
																roomId,
																`${member.name} odadan çıkarıldı.`,
																"warning",
															);
														}}
													/>
													<ActionMenuItem
														tone="destructive"
														icon={<Ban className="h-4 w-4" />}
														label="Yasakla"
														onClick={() => {
															setOpenMenuId(null);
															setMemberToBan(member);
														}}
													/>
												</>
											) : null}
										</ActionMenu>
									) : null}
								</li>
							);
						})}
					</ul>
				)}
			</ScrollArea>

			<MemberProfileDialog
				member={selectedMember}
				onOpenChange={(open) => {
					if (!open) {
						setSelectedMember(null);
					}
				}}
			/>

			<ConfirmDangerDialog
				open={Boolean(memberToBan)}
				onOpenChange={(open) => {
					if (!open) {
						setMemberToBan(null);
					}
				}}
				title="Üyeyi Odadan Yasakla"
				description={
					memberToBan
						? `“${memberToBan.name}” bu odadan kalıcı olarak yasaklanacak.`
						: ""
				}
				warningText={`${memberToBan?.name ?? ""} kullanıcısının oda bağlantısı kesilecek ve bu odaya yeniden katılması engellenecektir.`}
				holdLabel="Yasaklamak için basılı tutun"
				confirmedLabel="Yasaklandı"
				duration={1400}
				onConfirm={() => {
					if (!memberToBan) {
						return;
					}
					banRoomMember(roomId, memberToBan.clientId);
					onSystemNotice?.(
						roomId,
						`${memberToBan.name} odadan yasaklandı.`,
						"danger",
					);
					setMemberToBan(null);
				}}
			/>
		</aside>
	);
}
