import { Link2 } from "lucide-react";
import { CopyButton } from "@/components/ui";
import type { RoomSummary } from "@/types/domain";
import { buildRoomInviteUrl } from "../lib/room-presets";
import { getActiveJoinCodes } from "../store/room-store";
import { RoomJoinCodeList } from "./RoomJoinCodeList";

export interface RoomInviteLinkBoxProps {
	room: RoomSummary;
	/** Renders the active join code list under the link (private rooms only). */
	showCodes?: boolean;
}

/** Invite link plus optional active join codes, each with a copy button. */
export function RoomInviteLinkBox({
	room,
	showCodes = true,
}: RoomInviteLinkBoxProps) {
	const isPrivate = room.visibility === "private";
	const activeJoinCodes = getActiveJoinCodes(room);
	const primaryCode = activeJoinCodes[0]?.code ?? room.joinCode;
	const inviteUrl = buildRoomInviteUrl(
		room.id,
		isPrivate ? primaryCode : undefined,
	);

	return (
		<div className="space-y-4">
			<div className="space-y-2">
				<span className="block text-sm font-medium text-foreground">
					Davet Bağlantısı
				</span>
				<div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface-2/60 p-3">
					<Link2 className="h-4 w-4 shrink-0 text-muted-foreground" />
					<span className="min-w-0 flex-1 truncate text-sm text-foreground">
						{inviteUrl}
					</span>
					<CopyButton value={inviteUrl} label="Kopyala" variant="outline" />
				</div>
			</div>

			{showCodes && isPrivate && activeJoinCodes.length > 0 ? (
				<div className="space-y-2">
					<span className="block text-sm font-medium text-foreground">
						Aktif Katılım Kodları
					</span>
					<RoomJoinCodeList codes={activeJoinCodes} />
				</div>
			) : null}
		</div>
	);
}
