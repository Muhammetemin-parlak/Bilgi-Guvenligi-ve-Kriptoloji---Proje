import { XOctagon } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { formatTime } from "@/lib/formatters";

export interface RoomTerminatedViewProps {
	roomName: string;
	reason: string;
	terminatedAt?: number;
	onReturnToRooms: () => void;
}

export function RoomTerminatedView({
	roomName,
	reason,
	terminatedAt,
	onReturnToRooms,
}: RoomTerminatedViewProps) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-8">
			<div className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-surface-2/60 p-6 text-center sm:p-8">
				<div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
					<XOctagon className="h-7 w-7 text-destructive" />
				</div>

				<div className="space-y-1.5">
					<h2 className="text-xl font-semibold text-foreground">
						Oda Sonlandırıldı
					</h2>
					<p className="text-base text-muted-foreground">{roomName}</p>
					<div className="pt-1">
						<Badge size="md" tone="danger" outline>
							Bellek Temizlendi
						</Badge>
					</div>
				</div>

				<div className="rounded-xl border border-border bg-background/40 p-3.5 text-left">
					<p className="text-sm text-foreground">{reason}</p>
					{terminatedAt ? (
						<p className="mt-1 text-[13px] text-muted-foreground">
							{formatTime(terminatedAt)}
						</p>
					) : null}
				</div>

				<p className="text-sm text-muted-foreground">
					Geçici mesajlar, dosya önizlemeleri ve oturum anahtarları kalıcı
					olarak temizlendi.
				</p>

				<Button type="button" variant="primary" onClick={onReturnToRooms}>
					Odalara Dön
				</Button>
			</div>
		</div>
	);
}
