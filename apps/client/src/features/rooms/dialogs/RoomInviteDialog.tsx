import { Button, Dialog, DialogClose, DialogContent } from "@/components/ui";
import type { RoomSummary } from "@/types/domain";
import { RoomInviteLinkBox } from "../components/RoomInviteLinkBox";

export interface RoomInviteDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	room: RoomSummary;
}

export function RoomInviteDialog({
	open,
	onOpenChange,
	room,
}: RoomInviteDialogProps) {
	const isPrivate = room.visibility === "private";

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				title={`${room.name} — Davet Et`}
				description={
					isPrivate
						? "Özel odaya yalnızca bu davet bağlantısı veya aktif katılım kodları ile katılınabilir."
						: "Bu bağlantıyı paylaşarak diğer katılımcıları odaya davet edebilirsiniz."
				}
			>
				<div className="space-y-4">
					<RoomInviteLinkBox room={room} />
					<div className="flex items-center justify-end pt-2">
						<DialogClose asChild>
							<Button type="button" variant="primary" size="sm">
								Tamam
							</Button>
						</DialogClose>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
