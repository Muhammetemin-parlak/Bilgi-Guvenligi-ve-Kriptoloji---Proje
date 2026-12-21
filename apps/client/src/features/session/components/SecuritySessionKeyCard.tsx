import { Eye, EyeOff, RefreshCw } from "lucide-react";
import { Badge, Button, CopyButton } from "@/components/ui";
import {
	formatFileSize,
	formatFullDateTime,
	formatHexGroups,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { HandshakeMetrics } from "@/types/domain";

const MASKED_KEY = "•••• •••• •••• •••• •••• •••• •••• ••••";

export interface SecuritySessionKeyCardProps {
	isSecure: boolean;
	isHandshaking: boolean;
	hasUnsavedChanges?: boolean;
	sessionKeyHex: string | null;
	isKeyRevealed: boolean;
	onToggleKeyRevealed: () => void;
	onRefreshKey: () => void;
	handshakeCount: number;
	lastHandshakeAt: number;
	metrics: HandshakeMetrics | null;
}

export function SecuritySessionKeyCard({
	isSecure,
	isHandshaking,
	hasUnsavedChanges = false,
	sessionKeyHex,
	isKeyRevealed,
	onToggleKeyRevealed,
	onRefreshKey,
	handshakeCount,
	lastHandshakeAt,
	metrics,
}: SecuritySessionKeyCardProps) {
	const hasKey = isSecure && Boolean(sessionKeyHex);
	const keyDisplay = isHandshaking
		? "El sıkışma sürüyor…"
		: hasKey && sessionKeyHex
			? isKeyRevealed
				? formatHexGroups(sessionKeyHex, 4)
				: MASKED_KEY
			: "Anahtar bekleniyor";

	const badgeTone = !isSecure
		? "neutral"
		: isHandshaking
			? "info"
			: hasKey
				? "success"
				: "warning";

	const badgeLabel = !isSecure
		? "Devre dışı"
		: isHandshaking
			? "El sıkışma…"
			: hasKey
				? "Aktif"
				: "Bekleniyor";

	return (
		<section className="space-y-2">
			<div className="flex items-center justify-between gap-2">
				<h3 className="text-sm font-medium text-foreground">Oturum Anahtarı</h3>
				<Badge size="sm" tone={badgeTone}>
					{badgeLabel}
				</Badge>
			</div>

			{!isSecure ? (
				<div className="rounded-xl border border-border bg-surface-2/60 px-3.5 py-3 text-[13px] text-muted-foreground">
					Düz metin modunda oturum anahtarı kullanılmaz.
				</div>
			) : (
				<div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-surface-2/60 text-[13px]">
					<div className="min-w-0 px-3.5 py-2.5">
						<div className="flex items-center justify-between gap-2">
							<span className="text-muted-foreground">AES-128 Anahtarı</span>
							<div className="flex items-center gap-0.5">
								<Button
									type="button"
									variant="ghost"
									size="sm"
									disabled={!hasKey}
									onClick={onToggleKeyRevealed}
									aria-label={
										isKeyRevealed ? "Anahtarı gizle" : "Anahtarı göster"
									}
									title={isKeyRevealed ? "Gizle" : "Göster"}
									className="size-6 p-0 text-muted-foreground hover:text-foreground"
								>
									{isKeyRevealed ? (
										<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
									) : (
										<Eye className="h-3.5 w-3.5" aria-hidden="true" />
									)}
								</Button>
								<CopyButton
									value={sessionKeyHex ?? ""}
									label="Oturum anahtarını kopyala"
									iconOnly
									variant="plain"
									disabled={!hasKey}
									className="h-6 w-6 shrink-0"
								/>
							</div>
						</div>
						<p
							className={cn(
								"mt-1.5 break-words text-[13px] font-medium leading-relaxed tracking-wide tabular-nums",
								hasKey ? "text-foreground" : "text-muted-foreground",
							)}
						>
							{keyDisplay}
						</p>
					</div>

					<dl className="divide-y divide-border/60">
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="text-muted-foreground">El Sıkışma</dt>
							<dd className="text-right font-medium text-foreground tabular-nums">
								{handshakeCount > 0 ? `${handshakeCount} kez` : "—"}
							</dd>
						</div>
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="shrink-0 text-muted-foreground">
								En Son El Sıkışma
							</dt>
							<dd className="text-right font-medium text-foreground tabular-nums">
								{lastHandshakeAt > 0
									? formatFullDateTime(lastHandshakeAt)
									: "—"}
							</dd>
						</div>
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="text-muted-foreground">Üretim · Değişim</dt>
							<dd className="text-right font-medium text-foreground tabular-nums">
								{metrics
									? `${metrics.keyGenMs.toFixed(2)} ms · ${metrics.exchangeMs.toFixed(2)} ms`
									: "—"}
							</dd>
						</div>
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<dt className="text-muted-foreground">El Sıkışma Paketi</dt>
							<dd className="text-right font-medium text-foreground tabular-nums">
								{metrics ? formatFileSize(metrics.packetBytes) : "—"}
							</dd>
						</div>
					</dl>

					<div className="px-3.5 py-2.5">
						<Button
							type="button"
							variant="secondary"
							size="sm"
							disabled={isHandshaking || hasUnsavedChanges}
							onClick={onRefreshKey}
							className="w-full justify-center"
						>
							<RefreshCw
								className={cn("h-3.5 w-3.5", isHandshaking && "animate-spin")}
								aria-hidden="true"
							/>
							<span>Anahtarı Yenile</span>
						</Button>
					</div>
				</div>
			)}
		</section>
	);
}
