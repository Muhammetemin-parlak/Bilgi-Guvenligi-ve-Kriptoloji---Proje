import type {
	AesEngine,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import { useSelector } from "@tanstack/react-store";
import { AlertTriangle, Eye, EyeOff, RefreshCw } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
	setSecurityCenterOpen,
	workspaceUiStore,
} from "@/app/workspace-ui-store";
import {
	Button,
	CopyButton,
	Drawer,
	DrawerContent,
	SegmentedControl,
	Select,
} from "@/components/ui";
import { useActiveRoomId } from "@/hooks";
import {
	AES_ENGINE_LABELS,
	KEY_EXCHANGE_OPTIONS,
	KEY_EXCHANGE_SPECS,
	SECURITY_MODE_SHORT_LABELS,
} from "@/lib/crypto-labels";
import { formatHexGroups, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
	requestKeyExchange,
	sessionStore,
	setAesEngine,
	setKeyExchangeMethod,
	setSecurityMode,
} from "../store/session-store";

export interface SecurityCenterDrawerProps {
	onKeyExchangeMethodConfirmed?: (
		roomId: string,
		method: KeyExchangeMethod,
	) => void;
	onKeyRefreshed?: (roomId: string, method: KeyExchangeMethod) => void;
}

const MODE_SEGMENTS = [
	{ value: "SECURE", label: SECURITY_MODE_SHORT_LABELS.SECURE },
	{ value: "INSECURE", label: SECURITY_MODE_SHORT_LABELS.INSECURE },
];

const AES_ENGINE_SEGMENTS = [
	{ value: "LIBRARY", label: AES_ENGINE_LABELS.LIBRARY },
	{ value: "MANUAL", label: AES_ENGINE_LABELS.MANUAL },
];

const KEY_EXCHANGE_SELECT_OPTIONS = KEY_EXCHANGE_OPTIONS.map(({ value }) => ({
	value,
	label: KEY_EXCHANGE_SPECS[value].label,
}));

const MASKED_KEY = "•••• •••• •••• •••• •••• •••• •••• ••••";

export function SecurityCenterDrawer({
	onKeyExchangeMethodConfirmed,
	onKeyRefreshed,
}: SecurityCenterDrawerProps = {}) {
	const open = useSelector(
		workspaceUiStore,
		(state) => state.isSecurityCenterOpen,
	);
	const status = useSelector(sessionStore, (state) => state.status);
	const mode = useSelector(sessionStore, (state) => state.mode);
	const method = useSelector(sessionStore, (state) => state.method);
	const aesEngine = useSelector(sessionStore, (state) => state.aesEngine);
	const metrics = useSelector(sessionStore, (state) => state.metrics);
	const handshakeCount = useSelector(
		sessionStore,
		(state) => state.handshakeCount,
	);
	const lastHandshakeAt = useSelector(
		sessionStore,
		(state) => state.lastHandshakeAt,
	);
	const sessionKeyHex = useSelector(
		sessionStore,
		(state) => state.sessionKeyHex,
	);

	const activeRoomId = useActiveRoomId();
	const isSecure = mode === "SECURE";
	const isHandshaking = status === "handshaking";
	const hasKey = isSecure && Boolean(sessionKeyHex);

	const [pendingMethod, setPendingMethod] = useState<KeyExchangeMethod | null>(
		null,
	);
	const [isKeyRevealed, setIsKeyRevealed] = useState(false);

	function handleMethodChange(next: KeyExchangeMethod) {
		if (next === method) {
			setPendingMethod(null);
			return;
		}
		// Without a session key there is nothing to renegotiate yet; the method
		// is used on the next switch to SECURE.
		if (!isSecure) {
			setKeyExchangeMethod(next);
			return;
		}
		if (activeRoomId) {
			setPendingMethod(next);
			return;
		}
		requestKeyExchange(next);
	}

	function handleConfirmMethod() {
		if (!pendingMethod) {
			return;
		}
		requestKeyExchange(pendingMethod);
		if (activeRoomId) {
			onKeyExchangeMethodConfirmed?.(activeRoomId, pendingMethod);
		}
		setPendingMethod(null);
	}

	function handleRefreshKey() {
		requestKeyExchange(method, () => {
			if (activeRoomId) {
				onKeyRefreshed?.(activeRoomId, method);
			}
		});
	}

	const keyText =
		hasKey && sessionKeyHex
			? isKeyRevealed
				? formatHexGroups(sessionKeyHex, 4)
				: MASKED_KEY
			: "—";

	function handleOpenChange(nextOpen: boolean) {
		setSecurityCenterOpen(nextOpen);
		if (!nextOpen) {
			setPendingMethod(null);
		}
	}

	return (
		<Drawer open={open} onOpenChange={handleOpenChange}>
			<DrawerContent
				side="right"
				title="Güvenlik Merkezi"
				description="Oturum şifrelemesi, anahtar değişimi ve AES motoru ayarları."
			>
				<div className="space-y-6">
					<div className="space-y-5">
						<Field label="Çalışma Modu">
							<SegmentedControl
								label="Çalışma Modu"
								fullWidth
								value={mode}
								onValueChange={(next) => setSecurityMode(next as SecurityMode)}
								options={MODE_SEGMENTS}
							/>
						</Field>

						<div className="space-y-2.5">
							<Select
								label="Anahtar Değişimi"
								value={pendingMethod ?? method}
								onValueChange={(next) =>
									handleMethodChange(next as KeyExchangeMethod)
								}
								options={KEY_EXCHANGE_SELECT_OPTIONS}
								disabled={isHandshaking}
							/>

							{pendingMethod ? (
								<div className="space-y-2.5 rounded-xl border border-warning/40 bg-warning/10 p-3 text-[13px]">
									<div className="flex items-start gap-2 text-warning">
										<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
										<p className="leading-snug">
											<strong>{KEY_EXCHANGE_SPECS[pendingMethod].label}</strong>{" "}
											seçimi aktif odaya yeniden katılmanızı gerektirir.
										</p>
									</div>
									<div className="flex justify-end gap-2">
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => setPendingMethod(null)}
										>
											Vazgeç
										</Button>
										<Button
											type="button"
											variant="warning"
											size="sm"
											onClick={handleConfirmMethod}
										>
											Onayla ve Yeniden Katıl
										</Button>
									</div>
								</div>
							) : null}
						</div>

						<Field label="AES Motoru">
							<SegmentedControl
								label="AES Motoru"
								fullWidth
								value={aesEngine}
								onValueChange={(next) => setAesEngine(next as AesEngine)}
								options={AES_ENGINE_SEGMENTS}
							/>
						</Field>
					</div>

					<div className="space-y-4 border-t border-border pt-5">
						<div className="space-y-2">
							<div className="flex items-center justify-between gap-2">
								<span className="text-sm font-medium text-foreground">
									Oturum Anahtarı
								</span>
								<div className="flex items-center gap-0.5">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										disabled={!hasKey}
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
										value={sessionKeyHex ?? ""}
										label="Anahtarı kopyala"
										iconOnly
										variant="plain"
										disabled={!hasKey}
										className="h-7 w-7 shrink-0"
									/>
								</div>
							</div>
							<p
								className={cn(
									"text-sm break-all tabular-nums",
									hasKey ? "text-foreground/90" : "text-muted-foreground",
								)}
							>
								{isHandshaking ? "El sıkışma sürüyor…" : keyText}
							</p>
							<Button
								type="button"
								variant="secondary"
								size="sm"
								disabled={!isSecure || isHandshaking}
								onClick={handleRefreshKey}
								className="w-full justify-center"
							>
								<RefreshCw
									className={cn("h-3.5 w-3.5", isHandshaking && "animate-spin")}
								/>
								<span>Anahtarı Yenile</span>
							</Button>
						</div>

						<dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-[13px]">
							<StatRow
								label="El Sıkışma"
								value={
									handshakeCount > 0 && lastHandshakeAt > 0
										? `${handshakeCount} kez · ${formatTime(lastHandshakeAt)}`
										: "—"
								}
							/>
							<StatRow
								label="Üretim"
								value={metrics ? `${metrics.keyGenMs.toFixed(2)} ms` : "—"}
							/>
							<StatRow
								label="Değişim"
								value={metrics ? `${metrics.exchangeMs.toFixed(2)} ms` : "—"}
							/>
							<StatRow
								label="Paket"
								value={metrics ? `${metrics.packetBytes} B` : "—"}
							/>
						</dl>
					</div>
				</div>
			</DrawerContent>
		</Drawer>
	);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="grid gap-2">
			<span className="text-sm font-medium text-foreground">{label}</span>
			{children}
		</div>
	);
}

function StatRow({ label, value }: { label: string; value: string }) {
	return (
		<>
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="text-right font-medium text-foreground tabular-nums">
				{value}
			</dd>
		</>
	);
}
