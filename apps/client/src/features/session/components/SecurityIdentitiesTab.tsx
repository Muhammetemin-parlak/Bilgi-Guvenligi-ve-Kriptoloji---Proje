import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge, CopyButton } from "@/components/ui";
import { formatHexGroups } from "@/lib/formatters";
import type { ServerTrustInfo } from "@/transport";

export interface SecurityIdentitiesTabProps {
	serverTrust: ServerTrustInfo | null;
	handshakeError: string | null;
	keyFingerprintHex: string | null;
	publicKeyBase64: string | null;
}

export function SecurityIdentitiesTab({
	serverTrust,
	handshakeError,
	keyFingerprintHex,
	publicKeyBase64,
}: SecurityIdentitiesTabProps) {
	return (
		<div className="space-y-5">
			<section className="space-y-2">
				<div className="flex items-center justify-between gap-2">
					<h3 className="text-sm font-medium text-foreground">
						Sunucu Kimliği
					</h3>
					{serverTrust ? (
						<Badge
							size="sm"
							tone="success"
							icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
						>
							Doğrulandı
						</Badge>
					) : handshakeError ? (
						<Badge
							size="sm"
							tone="danger"
							icon={<ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
						>
							Doğrulanamadı
						</Badge>
					) : (
						<Badge size="sm" tone="neutral">
							Bekleniyor
						</Badge>
					)}
				</div>

				{serverTrust ? (
					<dl className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-surface-2/60 text-[13px]">
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="shrink-0 text-muted-foreground">Veren</dt>
							<dd className="truncate text-right font-medium text-foreground">
								{serverTrust.issuer}
							</dd>
						</div>
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="shrink-0 text-muted-foreground">Konu</dt>
							<dd className="truncate text-right font-medium text-foreground">
								{serverTrust.subjectId}
							</dd>
						</div>
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="shrink-0 text-muted-foreground">
								Geçerlilik Bitişi
							</dt>
							<dd className="text-right font-medium text-foreground tabular-nums">
								{new Date(serverTrust.expiresAt).toLocaleDateString("tr-TR")}
							</dd>
						</div>
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="shrink-0 text-muted-foreground">İmza</dt>
							<dd className="text-right font-medium text-foreground">
								ECDSA P-256
							</dd>
						</div>
						<div className="min-w-0 px-3.5 py-2.5">
							<div className="flex items-center justify-between gap-2">
								<dt className="text-muted-foreground">Parmak İzi (SHA-256)</dt>
								<CopyButton
									value={serverTrust.fingerprintHex}
									label="Sunucu parmak izini kopyala"
									iconOnly
									variant="plain"
									className="h-6 w-6 shrink-0"
								/>
							</div>
							<dd className="mt-1.5 break-words text-[13px] font-medium leading-relaxed tracking-wide tabular-nums text-foreground">
								{formatHexGroups(serverTrust.fingerprintHex)}
							</dd>
						</div>
					</dl>
				) : handshakeError ? (
					<div className="space-y-1.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-[13px]">
						<p className="font-medium text-destructive">{handshakeError}</p>
						<p className="text-muted-foreground">
							Güvenli el sıkışma doğrulanamadığı için bağlantı kapatıldı.
						</p>
					</div>
				) : (
					<div className="rounded-xl border border-border bg-surface-2/60 px-3.5 py-3 text-[13px] text-muted-foreground">
						Sunucu kimliği yalnızca güvenli el sıkışmada doğrulanır.
					</div>
				)}
			</section>

			<section className="space-y-2">
				<div className="flex items-center justify-between gap-2">
					<h3 className="text-sm font-medium text-foreground">
						Cihaz Kimliğim
					</h3>
					<Badge size="sm" tone={publicKeyBase64 ? "success" : "neutral"}>
						{publicKeyBase64 ? "Kayıtlı" : "Bekleniyor"}
					</Badge>
				</div>

				<dl className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-surface-2/60 text-[13px]">
					<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
						<dt className="shrink-0 text-muted-foreground">Anahtar Türü</dt>
						<dd className="text-right font-medium text-foreground">
							ECDSA P-256
						</dd>
					</div>
					<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
						<dt className="shrink-0 text-muted-foreground">Saklama</dt>
						<dd className="text-right font-medium text-foreground">
							Tarayıcı (dışa aktarılamaz)
						</dd>
					</div>
					<div className="min-w-0 px-3.5 py-2.5">
						<div className="flex items-center justify-between gap-2">
							<dt className="text-muted-foreground">Parmak İzi (SHA-256)</dt>
							{keyFingerprintHex ? (
								<CopyButton
									value={keyFingerprintHex}
									label="Cihaz parmak izini kopyala"
									iconOnly
									variant="plain"
									className="h-6 w-6 shrink-0"
								/>
							) : null}
						</div>
						<dd className="mt-1.5">
							{keyFingerprintHex ? (
								<span className="block break-words text-[13px] font-medium leading-relaxed tracking-wide tabular-nums text-foreground">
									{formatHexGroups(keyFingerprintHex)}
								</span>
							) : (
								<span className="text-muted-foreground">
									Bağlantı sırasında oluşturulur
								</span>
							)}
						</dd>
					</div>
				</dl>
			</section>
		</div>
	);
}
