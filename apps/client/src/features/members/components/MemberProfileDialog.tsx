import { KeyRound } from "lucide-react";
import {
	Avatar,
	Button,
	Dialog,
	DialogClose,
	DialogContent,
} from "@/components/ui";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { fnv1aHash } from "@/lib/formatters";
import type { RoomMember } from "@/types/domain";

function buildMockFingerprint(clientId: string): string {
	const hex = fnv1aHash(clientId).toString(16).toUpperCase().padStart(8, "0");
	return `${hex.slice(0, 4)} · ${hex.slice(4, 8)} · A9F2 · 4C1E`;
}

export interface MemberProfileDialogProps {
	member: RoomMember | null;
	onOpenChange: (open: boolean) => void;
}

export function MemberProfileDialog({
	member,
	onOpenChange,
}: MemberProfileDialogProps) {
	return (
		<Dialog open={Boolean(member)} onOpenChange={onOpenChange}>
			{member ? (
				<DialogContent
					title={member.name}
					description={
						member.online ? "Çevrimiçi katılımcı" : "Uzakta katılımcı"
					}
				>
					<div className="space-y-3 text-sm">
						<div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 p-3">
							<Avatar
								name={member.name}
								src={member.avatarUrl}
								size="lg"
								status={member.online ? "online" : "offline"}
							/>
							<div className="min-w-0">
								<p className="truncate text-base font-semibold text-foreground">
									{member.name}
								</p>
								<p className="text-[13px] text-muted-foreground">
									{member.secure
										? "Uçtan uca şifreli oturum"
										: "Şifresiz oturum"}
								</p>
							</div>
						</div>

						<div className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3 text-[13px]">
							<div className="flex items-center justify-between">
								<span className="text-muted-foreground">Anahtar Değişimi</span>
								<span className="font-medium text-foreground">
									{member.method
										? KEY_EXCHANGE_SPECS[member.method].label
										: "Yok (Düz metin)"}
								</span>
							</div>
							<div className="flex items-center justify-between">
								<span className="inline-flex items-center gap-1.5 text-muted-foreground">
									<KeyRound className="h-3.5 w-3.5" />
									<span>Parmak İzi</span>
								</span>
								<span className="font-medium text-foreground">
									{member.secure ? buildMockFingerprint(member.clientId) : "—"}
								</span>
							</div>
						</div>

						<div className="flex justify-end">
							<DialogClose asChild>
								<Button type="button" variant="primary" size="sm">
									Kapat
								</Button>
							</DialogClose>
						</div>
					</div>
				</DialogContent>
			) : null}
		</Dialog>
	);
}
