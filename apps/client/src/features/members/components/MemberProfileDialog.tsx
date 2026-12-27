import { ShieldAlert, ShieldCheck } from "lucide-react";
import { memo, useEffect, useState } from "react";
import {
	Avatar,
	Badge,
	Button,
	CopyButton,
	Dialog,
	DialogClose,
	DialogContent,
	Skeleton,
} from "@/components/ui";
import { computePublicKeyFingerprintHex } from "@/lib/client-identity";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { formatHexGroups } from "@/lib/formatters";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import type { RoomMember } from "@/types/domain";

export interface MemberProfileDialogProps {
	member: RoomMember | null;
	onOpenChange: (open: boolean) => void;
}

export const MemberProfileDialog = memo(function MemberProfileDialog({
	member,
	onOpenChange,
}: MemberProfileDialogProps) {
	// Keep the last selected member mounted while the dialog plays its exit transition.
	const [cachedMember, setCachedMember] = useState<RoomMember | null>(member);
	useEffect(() => {
		if (member) {
			setCachedMember(member);
		}
	}, [member]);

	const activeMember = member ?? cachedMember;
	const [fingerprintHex, setFingerprintHex] = useState<string | null>(null);
	const [fingerprintState, setFingerprintState] = useState<
		"idle" | "loading" | "error"
	>("idle");
	const publicKeyBase64 = activeMember?.publicKeyBase64;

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
			{activeMember ? (
				<DialogContent title="Katılımcı Profili">
					<div className="space-y-3.5 text-sm">
						<div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 p-3.5">
							<div className="flex min-w-0 items-center gap-3">
								<Avatar
									name={activeMember.name}
									src={resolveRelayAssetUrl(activeMember.avatarUrl)}
									size="lg"
									status={activeMember.online ? "online" : "offline"}
								/>
								<div className="min-w-0">
									<p className="truncate text-base font-semibold text-foreground">
										{activeMember.name}
									</p>
									<p className="text-[13px] text-muted-foreground">
										{activeMember.online ? "Çevrimiçi" : "Uzakta"}
									</p>
								</div>
							</div>
							<Badge
								size="sm"
								tone={activeMember.secure ? "success" : "warning"}
								icon={
									activeMember.secure ? (
										<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
									) : (
										<ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
									)
								}
								className="shrink-0"
							>
								{activeMember.secure ? "Güvenli" : "Güvensiz"}
							</Badge>
						</div>

						<dl className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-surface-2/60 text-[13px]">
							<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
								<dt className="shrink-0 text-muted-foreground">
									Anahtar Değişimi
								</dt>
								<dd className="text-right font-medium text-foreground">
									{activeMember.method
										? KEY_EXCHANGE_SPECS[activeMember.method].label
										: "Yok (Düz metin)"}
								</dd>
							</div>

							{publicKeyBase64 ? (
								<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
									<dt className="shrink-0 text-muted-foreground">
										Anahtar Türü
									</dt>
									<dd className="text-right font-medium text-foreground">
										ECDSA P-256 (65 B)
									</dd>
								</div>
							) : null}

							<div className="min-w-0 px-3.5 py-2.5">
								<div className="flex items-center justify-between gap-2">
									<dt className="text-muted-foreground">
										Parmak İzi (SHA-256)
									</dt>
									{fingerprintHex ? (
										<CopyButton
											value={fingerprintHex}
											label="Parmak izini kopyala"
											iconOnly
											variant="plain"
											className="h-6 w-6 shrink-0"
										/>
									) : null}
								</div>
								<dd className="mt-1.5">
									{!publicKeyBase64 ? (
										<span className="text-muted-foreground">
											Kimlik anahtarı paylaşılmadı
										</span>
									) : fingerprintState === "loading" ? (
										<output
											className="block space-y-1.5"
											aria-label="Parmak izi hesaplanıyor"
										>
											<Skeleton className="h-4 w-full" />
											<Skeleton className="h-4 w-3/4" />
										</output>
									) : fingerprintHex ? (
										<span className="block break-words text-[13px] font-medium leading-relaxed tracking-wide tabular-nums text-foreground">
											{formatHexGroups(fingerprintHex)}
										</span>
									) : fingerprintState === "error" ? (
										<span className="text-destructive">
											Parmak izi hesaplanamadı
										</span>
									) : (
										<span className="text-muted-foreground">—</span>
									)}
								</dd>
							</div>
						</dl>

						<div className="flex justify-end pt-1">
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
});
