import { KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import {
	Avatar,
	Button,
	CopyButton,
	Dialog,
	DialogClose,
	DialogContent,
} from "@/components/ui";
import { computePublicKeyFingerprintHex } from "@/lib/client-identity";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { formatFingerprintGroups } from "@/lib/formatters";
import type { RoomMember } from "@/types/domain";

export interface MemberProfileDialogProps {
	member: RoomMember | null;
	onOpenChange: (open: boolean) => void;
}

export function MemberProfileDialog({
	member,
	onOpenChange,
}: MemberProfileDialogProps) {
	const [fingerprintHex, setFingerprintHex] = useState<string | null>(null);
	const [fingerprintState, setFingerprintState] = useState<
		"idle" | "loading" | "error"
	>("idle");
	const publicKeyBase64 = member?.publicKeyBase64;

	useEffect(() => {
		setFingerprintHex(null);
		if (!publicKeyBase64) {
			setFingerprintState("idle");
			return;
		}
		let cancelled = false;
		setFingerprintState("loading");
		computePublicKeyFingerprintHex(publicKeyBase64)
			.then((hex) => {
				if (!cancelled) {
					setFingerprintHex(hex);
					setFingerprintState("idle");
				}
			})
			.catch(() => {
				if (!cancelled) {
					setFingerprintState("error");
				}
			});
		return () => {
			cancelled = true;
		};
	}, [publicKeyBase64]);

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
									{member.secure ? "Oturumu güvenli" : "Oturumu güvensiz"}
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
							<div className="flex items-center justify-between gap-2">
								<span className="inline-flex items-center gap-1.5 text-muted-foreground">
									<KeyRound className="h-3.5 w-3.5" />
									<span>Parmak İzi (SHA-256)</span>
								</span>
								{publicKeyBase64 ? (
									<span className="inline-flex min-w-0 items-center gap-1">
										<span
											className="truncate font-mono text-[11px] font-medium text-foreground"
											title={fingerprintHex ?? undefined}
										>
											{fingerprintState === "loading"
												? "Hesaplanıyor…"
												: fingerprintHex
													? formatFingerprintGroups(fingerprintHex)
													: fingerprintState === "error"
														? "Hesaplanamadı"
														: "—"}
										</span>
										{fingerprintHex ? (
											<CopyButton
												value={fingerprintHex}
												label="Parmak izini kopyala"
												iconOnly
												variant="plain"
												className="h-6 w-6 shrink-0"
											/>
										) : null}
									</span>
								) : (
									<span className="font-medium text-muted-foreground">
										Kimlik anahtarı paylaşılmadı
									</span>
								)}
							</div>
							{publicKeyBase64 ? (
								<div className="flex items-center justify-between">
									<span className="text-muted-foreground">Anahtar Türü</span>
									<span className="font-medium text-foreground">
										ECDSA P-256 (65 B)
									</span>
								</div>
							) : null}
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
