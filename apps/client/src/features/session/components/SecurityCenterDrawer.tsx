import type {
	AesEngine,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import { useSelector } from "@tanstack/react-store";
import { Activity, AlertTriangle, KeyRound } from "lucide-react";
import { useState } from "react";
import {
	setSecurityCenterOpen,
	workspaceUiStore,
} from "@/app/workspace-ui-store";
import { SecurityModeBadge } from "@/components/SecurityModeBadge";
import {
	Badge,
	Button,
	Drawer,
	DrawerContent,
	SegmentedControl,
} from "@/components/ui";
import { useActiveRoomId } from "@/hooks";
import {
	AES_ENGINE_OPTIONS,
	KEY_EXCHANGE_OPTIONS,
	KEY_EXCHANGE_SPECS,
	SECURITY_MODE_LABELS,
	SECURITY_MODE_OPTIONS,
} from "@/lib/crypto-labels";
import {
	requestKeyExchange,
	sessionStore,
	setAesEngine,
	setSecurityMode,
} from "../store/session-store";

export interface SecurityCenterDrawerProps {
	onKeyExchangeMethodConfirmed?: (
		roomId: string,
		method: KeyExchangeMethod,
	) => void;
}

export function SecurityCenterDrawer({
	onKeyExchangeMethodConfirmed,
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

	const activeRoomId = useActiveRoomId();
	const hasActiveRoom = Boolean(activeRoomId);

	const [pendingMethod, setPendingMethod] = useState<KeyExchangeMethod | null>(
		null,
	);

	function handleOpenChange(nextOpen: boolean) {
		setSecurityCenterOpen(nextOpen);
		if (!nextOpen) {
			setPendingMethod(null);
		}
	}

	function handleMethodSelect(next: KeyExchangeMethod) {
		if (next === method) {
			setPendingMethod(null);
			return;
		}
		if (hasActiveRoom) {
			setPendingMethod(next);
			return;
		}
		requestKeyExchange(next);
	}

	function handleConfirmRejoinMethod() {
		if (!pendingMethod) {
			return;
		}
		requestKeyExchange(pendingMethod);
		if (activeRoomId && onKeyExchangeMethodConfirmed) {
			onKeyExchangeMethodConfirmed(activeRoomId, pendingMethod);
		}
		setPendingMethod(null);
	}

	return (
		<Drawer open={open} onOpenChange={handleOpenChange}>
			<DrawerContent
				side="right"
				title="Güvenlik Merkezi"
				description="Oturum şifrelemesi, anahtar değişimi ve AES motoru ayarları."
			>
				<div className="space-y-5">
					<section className="space-y-4">
						<div className="space-y-2">
							<div className="flex items-center justify-between gap-2">
								<span className="text-sm font-medium text-foreground">
									Çalışma Modu
								</span>
								<SecurityModeBadge mode={mode} size="md" />
							</div>
							<SegmentedControl
								label="Çalışma Modu"
								fullWidth
								value={mode}
								onValueChange={(next) => setSecurityMode(next as SecurityMode)}
								options={SECURITY_MODE_OPTIONS.map(({ value }) => ({
									value,
									label: SECURITY_MODE_LABELS[value],
								}))}
							/>
						</div>

						<div className="space-y-2">
							<div className="flex items-center justify-between gap-2">
								<span className="text-sm font-medium text-foreground">
									Anahtar Değişimi
								</span>
								<Badge
									size="md"
									tone={status === "handshaking" ? "warning" : "info"}
									icon={<KeyRound className="h-3.5 w-3.5" />}
								>
									{status === "handshaking" ? "El Sıkışma" : "128-bit Hazır"}
								</Badge>
							</div>
							<SegmentedControl
								label="Anahtar Değişimi Yöntemi"
								fullWidth
								value={pendingMethod ?? method}
								onValueChange={(next) =>
									handleMethodSelect(next as KeyExchangeMethod)
								}
								options={[...KEY_EXCHANGE_OPTIONS]}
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
											onClick={handleConfirmRejoinMethod}
										>
											Onayla ve Yeniden Katıl
										</Button>
									</div>
								</div>
							) : null}

							{metrics ? (
								<dl className="grid grid-cols-3 gap-3 pt-1 text-[13px]">
									<div>
										<dt className="text-muted-foreground">Üretim</dt>
										<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
											{metrics.keyGenMs.toFixed(2)} ms
										</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Değişim</dt>
										<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
											{metrics.exchangeMs.toFixed(2)} ms
										</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Paket</dt>
										<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
											{metrics.packetBytes} B
										</dd>
									</div>
								</dl>
							) : (
								<p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
									<Activity className="h-3.5 w-3.5" />
									<span>Henüz el sıkışma ölçümü yok.</span>
								</p>
							)}
						</div>

						<div className="space-y-2">
							<span className="block text-sm font-medium text-foreground">
								AES-128-CBC Motoru
							</span>
							<SegmentedControl
								label="AES-128-CBC Motoru"
								fullWidth
								value={aesEngine}
								onValueChange={(next) => setAesEngine(next as AesEngine)}
								options={[...AES_ENGINE_OPTIONS]}
							/>
						</div>
					</section>
				</div>
			</DrawerContent>
		</Drawer>
	);
}
