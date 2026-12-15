import { ConfirmDangerDialog } from "@/components/ConfirmDangerDialog";

export interface RoomDestroyDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	roomName: string;
	onConfirmDestroy: () => void;
	isDestroying?: boolean;
}

export function RoomDestroyDialog({
	open,
	onOpenChange,
	roomName,
	onConfirmDestroy,
	isDestroying = false,
}: RoomDestroyDialogProps) {
	return (
		<ConfirmDangerDialog
			open={open}
			onOpenChange={onOpenChange}
			title="Odayı Kalıcı Olarak Sonlandır"
			description={`“${roomName}” odası sonlandırılacak. Bu işlem geri alınamaz.`}
			warningText={`Tüm katılımcıların bağlantısı kesilecek. ${roomName} odasına ait mesajlar, dosya arabellekleri ve oturum anahtarları kalıcı olarak silinecektir.`}
			holdLabel="Sonlandırmak için basılı tutun"
			busyLabel="Sonlandırılıyor..."
			confirmedLabel="Oda Sonlandırıldı"
			isPending={isDestroying}
			onConfirm={onConfirmDestroy}
		/>
	);
}
