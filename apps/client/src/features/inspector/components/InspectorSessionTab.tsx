import { useSelector } from "@tanstack/react-store";
import {
	Eye,
	EyeOff,
	KeyRound,
	RefreshCw,
	ShieldAlert,
	ShieldCheck,
	SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import { setSecurityCenterOpen } from "@/app/workspace-ui-store";
import { Badge, Button, CopyButton } from "@/components/ui";
import { useRoom } from "@/features/rooms";
import { requestKeyExchange, sessionStore } from "@/features/session";
import { AES_ENGINE_LABELS, KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { formatTime } from "@/lib/formatters";
import { getWebSocketUrl } from "@/lib/ws-config";
import {
	formatHexGroups,
	getWiresharkFilterFromWsUrl,
} from "../model/packet-model";

export interface InspectorSessionTabProps {
	roomId: string;
}

export function InspectorSessionTab({ roomId }: InspectorSessionTabProps) {
	const liveSessionKeyHex = useSelector(
		sessionStore,
		(state) => state.sessionKeyHex,
	);
	const status = useSelector(sessionStore, (state) => state.status);
	const method = useSelector(sessionStore, (state) => state.method);
	const aesEngine = useSelector(sessionStore, (state) => state.aesEngine);
	const handshakeCount = useSelector(
		sessionStore,
		(state) => state.handshakeCount,
	);
	const lastHandshakeAt = useSelector(
		sessionStore,
		(state) => state.lastHandshakeAt,
	);
	const room = useRoom(roomId);

	const [isKeyRevealed, setIsKeyRevealed] = useState(false);

	const isRoomSecure = (room?.mode ?? "SECURE") === "SECURE";
	const activeSpec = KEY_EXCHANGE_SPECS[method];
	const formattedKey = !liveSessionKeyHex
		? "Anahtar henüz türetilmedi"
		: isKeyRevealed
			? formatHexGroups(liveSessionKeyHex, 4)
			: "•••• •••• •••• •••• •••• •••• •••• ••••";
	const wiresharkFilter = getWiresharkFilterFromWsUrl(getWebSocketUrl());

	return (
		<div className="space-y-3">
			<section className="space-y-3 rounded-xl border border-border bg-surface-2/50 p-3">
				<div className="flex items-center justify-between gap-2">
					<span className="text-sm font-semibold text-foreground">
						Oda Kripto Durumu
					</span>
					<Badge
						size="md"
						tone={isRoomSecure ? "success" : "info"}
						icon={
							isRoomSecure ? (
								<ShieldCheck className="h-3.5 w-3.5" />
							) : (
								<ShieldAlert className="h-3.5 w-3.5" />
							)
						}
					>
						{isRoomSecure ? "Zorunlu Şifreli" : "İsteğe Bağlı"}
					</Badge>
				</div>

				<dl className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-[13px]">
					<dt className="text-muted-foreground">Anahtar Değişimi</dt>
					<dd className="min-w-0 truncate text-right font-medium text-foreground">
						{activeSpec.label}
					</dd>
					<dt className="text-muted-foreground">Şifreleme Motoru</dt>
					<dd className="min-w-0 truncate text-right font-medium text-foreground">
						{AES_ENGINE_LABELS[aesEngine]}
					</dd>
					<dt className="text-muted-foreground">El Sıkışma</dt>
					<dd className="min-w-0 truncate text-right text-foreground tabular-nums">
						{handshakeCount} kez · {formatTime(lastHandshakeAt)}
					</dd>
				</dl>
			</section>

			<section className="space-y-2.5 rounded-xl border border-border bg-surface-2/50 p-3">
				<div className="flex items-center justify-between gap-2">
					<span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
						<KeyRound className="h-4 w-4 text-primary" />
						Oturum Anahtarı
					</span>
					<div className="flex items-center gap-1">
						{liveSessionKeyHex ? (
							<>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => setIsKeyRevealed((prev) => !prev)}
									aria-label={
										isKeyRevealed ? "Anahtarı gizle" : "Anahtarı göster"
									}
									title={isKeyRevealed ? "Gizle" : "Göster"}
									className="size-7 p-0 text-muted-foreground hover:text-foreground"
								>
									{isKeyRevealed ? (
										<EyeOff className="h-3.5 w-3.5" />
									) : (
										<Eye className="h-3.5 w-3.5" />
									)}
								</Button>
								<CopyButton
									value={liveSessionKeyHex}
									label="Anahtarı kopyala"
									iconOnly
									variant="plain"
									className="h-7 w-7 shrink-0"
								/>
							</>
						) : null}
					</div>
				</div>

				<p className="rounded-lg border border-border/70 bg-surface-1 px-2.5 py-2 text-[13px] break-all text-foreground/90">
					{formattedKey}
				</p>

				<Button
					type="button"
					variant="secondary"
					size="sm"
					disabled={status === "handshaking"}
					onClick={() => requestKeyExchange(method)}
					className="w-full justify-center"
				>
					<RefreshCw className="h-3.5 w-3.5" />
					<span>Anahtarı Yenile</span>
				</Button>
			</section>

			<section className="space-y-2 rounded-xl border border-border bg-surface-2/50 p-3">
				<div className="flex items-center justify-between gap-2">
					<span className="text-sm font-semibold text-foreground">
						Wireshark Filtresi
					</span>
					<CopyButton
						value={wiresharkFilter}
						label="Filtreyi kopyala"
						iconOnly
						variant="plain"
						className="h-7 w-7 shrink-0"
					/>
				</div>
				<p className="rounded-lg border border-border/70 bg-surface-1 px-2.5 py-2 text-[13px] break-all text-muted-foreground">
					{wiresharkFilter}
				</p>
			</section>

			<Button
				type="button"
				variant="secondary"
				size="sm"
				onClick={() => setSecurityCenterOpen(true)}
				className="w-full justify-center"
			>
				<SlidersHorizontal className="h-3.5 w-3.5" />
				<span>Güvenlik Merkezini Aç</span>
			</Button>
		</div>
	);
}
