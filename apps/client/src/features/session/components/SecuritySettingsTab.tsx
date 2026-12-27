import type {
	AesEngine,
	KeyExchangeMethod,
	SecurityMode,
} from "@kripto/protocol";
import { useForm } from "@tanstack/react-form";
import { AlertTriangle, Info } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import {
	Button,
	type Segment,
	SegmentedControl,
	Select,
	Switch,
} from "@/components/ui";
import {
	AES_ENGINE_LABELS,
	KEY_EXCHANGE_OPTIONS,
	KEY_EXCHANGE_SPECS,
} from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";
import type { HandshakeMetrics } from "@/types/domain";
import {
	requestKeyExchange,
	setAesEngine,
	setKeyExchangeMethod,
	setSecurityMode,
} from "../store/session-store";
import { SecuritySessionKeyCard } from "./SecuritySessionKeyCard";

interface SecuritySettingsValues {
	mode: SecurityMode;
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
}

const AES_ENGINE_SEGMENTS: Segment[] = [
	{ value: "LIBRARY", label: AES_ENGINE_LABELS.LIBRARY },
	{ value: "MANUAL", label: AES_ENGINE_LABELS.MANUAL },
];

const KEY_EXCHANGE_SELECT_OPTIONS = KEY_EXCHANGE_OPTIONS.map(({ value }) => ({
	value,
	label: KEY_EXCHANGE_SPECS[value].label,
}));

function describeDraftConsequence(
	live: SecuritySettingsValues,
	draft: SecuritySettingsValues,
	hasActiveRoom: boolean,
): {
	tone: "primary" | "warning";
	message: string;
	submitLabel: string;
	submitVariant: "primary" | "warning";
} {
	const modeChanged = draft.mode !== live.mode;
	const methodChanged = draft.method !== live.method;

	if (modeChanged && draft.mode === "INSECURE") {
		return {
			tone: "warning",
			message: "Oturum anahtarı temizlenir, trafik şifresiz devam eder.",
			submitLabel: "Uygula",
			submitVariant: "warning",
		};
	}

	const triggersHandshake =
		(modeChanged && draft.mode === "SECURE") ||
		(draft.mode === "SECURE" && methodChanged);

	if (triggersHandshake) {
		const needsRejoin =
			hasActiveRoom && live.mode === "SECURE" && methodChanged;
		return {
			tone: "warning",
			message: needsRejoin
				? "Yeni el sıkışma başlatılır ve aktif odaya yeniden katılınır."
				: "Yeni el sıkışma başlatılır.",
			submitLabel: "Uygula",
			submitVariant: needsRejoin ? "warning" : "primary",
		};
	}

	return {
		tone: "primary",
		message: "Yalnızca yerel tercih güncellenir.",
		submitLabel: "Kaydet",
		submitVariant: "primary",
	};
}

export interface SecuritySettingsTabProps {
	drawerOpen: boolean;
	mode: SecurityMode;
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
	isHandshaking: boolean;
	activeRoomId?: string | null;
	sessionKeyHex: string | null;
	handshakeCount: number;
	lastHandshakeAt: number;
	metrics: HandshakeMetrics | null;
	onKeyExchangeMethodConfirmed?: (
		roomId: string,
		method: KeyExchangeMethod,
	) => void;
	onKeyRefreshed?: (roomId: string, method: KeyExchangeMethod) => void;
}

export function SecuritySettingsTab({
	drawerOpen,
	mode,
	method,
	aesEngine,
	isHandshaking,
	activeRoomId,
	sessionKeyHex,
	handshakeCount,
	lastHandshakeAt,
	metrics,
	onKeyExchangeMethodConfirmed,
	onKeyRefreshed,
}: SecuritySettingsTabProps) {
	const isSecure = mode === "SECURE";
	const encryptionSwitchId = useId();
	const [isKeyRevealed, setIsKeyRevealed] = useState(false);

	const form = useForm({
		defaultValues: {
			mode,
			method,
			aesEngine,
		} satisfies SecuritySettingsValues,
		onSubmit: ({ value }) => {
			if (value.aesEngine !== aesEngine) {
				setAesEngine(value.aesEngine);
			}

			if (value.mode === "INSECURE") {
				if (value.method !== method) {
					setKeyExchangeMethod(value.method);
				}
				if (mode !== "INSECURE") {
					setSecurityMode("INSECURE");
				}
			} else if (mode === "INSECURE") {
				if (value.method !== method) {
					setKeyExchangeMethod(value.method);
				}
				setSecurityMode("SECURE");
				if (activeRoomId && value.method !== method) {
					onKeyExchangeMethodConfirmed?.(activeRoomId, value.method);
				}
			} else if (value.method !== method) {
				requestKeyExchange(value.method);
				if (activeRoomId) {
					onKeyExchangeMethodConfirmed?.(activeRoomId, value.method);
				}
			}

			form.reset(value);
		},
	});

	// Keep draft synced with live session state when closed or clean.
	useEffect(() => {
		if (!drawerOpen) {
			setIsKeyRevealed(false);
			form.reset({ mode, method, aesEngine });
			return;
		}
		if (!form.state.isDirty) {
			form.reset({ mode, method, aesEngine });
		}
	}, [drawerOpen, mode, method, aesEngine, form]);

	function handleRefreshKey() {
		requestKeyExchange(method, () => {
			if (activeRoomId) {
				onKeyRefreshed?.(activeRoomId, method);
			}
		});
	}

	return (
		<form
			className="space-y-5"
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				void form.handleSubmit();
			}}
		>
			<form.Subscribe selector={(state) => state.values}>
				{(values) => {
					const draftIsSecure = values.mode === "SECURE";
					const isDirty =
						values.mode !== mode ||
						values.method !== method ||
						values.aesEngine !== aesEngine;
					const consequence = isDirty
						? describeDraftConsequence(
								{ mode, method, aesEngine },
								values,
								Boolean(activeRoomId),
							)
						: null;

					return (
						<>
							<div className="space-y-4">
								<form.Field name="mode">
									{(field) => (
										<div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 px-3.5 py-3">
											<label
												htmlFor={encryptionSwitchId}
												className="min-w-0 cursor-pointer"
											>
												<span className="block text-sm font-medium text-foreground">
													Oturum Şifrelemesi
												</span>
												<span className="block text-[13px] text-muted-foreground">
													{field.state.value === "SECURE"
														? "Aktif · AES-128-GCM"
														: "Kapalı · Düz metin"}
												</span>
											</label>
											<Switch
												id={encryptionSwitchId}
												checked={field.state.value === "SECURE"}
												disabled={isHandshaking}
												onCheckedChange={(checked) =>
													field.handleChange(checked ? "SECURE" : "INSECURE")
												}
											/>
										</div>
									)}
								</form.Field>

								<form.Field name="method">
									{(field) => (
										<SettingsField
											label="Anahtar Değişimi"
											hint={
												!draftIsSecure
													? "Bir sonraki şifreli oturumda kullanılır."
													: undefined
											}
										>
											<Select
												label="Anahtar Değişimi"
												hideLabel
												value={field.state.value}
												onValueChange={(next) =>
													field.handleChange(next as KeyExchangeMethod)
												}
												options={KEY_EXCHANGE_SELECT_OPTIONS}
												disabled={isHandshaking}
											/>
										</SettingsField>
									)}
								</form.Field>

								<form.Field name="aesEngine">
									{(field) => (
										<SettingsField
											label="AES Motoru"
											hint={
												!draftIsSecure
													? "Yalnızca şifreli modda geçerli."
													: undefined
											}
											muted={!draftIsSecure}
										>
											<div
												className={cn(
													!draftIsSecure && "pointer-events-none opacity-60",
												)}
												aria-disabled={!draftIsSecure}
											>
												<SegmentedControl
													label="AES Motoru"
													fullWidth
													value={field.state.value}
													onValueChange={(next) =>
														field.handleChange(next as AesEngine)
													}
													options={AES_ENGINE_SEGMENTS}
												/>
											</div>
										</SettingsField>
									)}
								</form.Field>
							</div>

							{consequence ? (
								<div
									className={cn(
										"space-y-3 rounded-xl border p-3.5 text-[13px]",
										consequence.tone === "warning"
											? "border-warning/40 bg-warning/10"
											: "border-primary/35 bg-primary/10",
									)}
								>
									<div
										className={cn(
											"flex items-start gap-2",
											consequence.tone === "warning"
												? "text-warning"
												: "text-primary",
										)}
									>
										{consequence.tone === "warning" ? (
											<AlertTriangle
												className="mt-0.5 h-4 w-4 shrink-0"
												aria-hidden="true"
											/>
										) : (
											<Info
												className="mt-0.5 h-4 w-4 shrink-0"
												aria-hidden="true"
											/>
										)}
										<p className="font-medium leading-snug">
											{consequence.message}
										</p>
									</div>
									<div className="flex justify-end gap-2">
										<Button
											type="button"
											variant="ghost"
											size="sm"
											disabled={isHandshaking}
											onClick={() => form.reset({ mode, method, aesEngine })}
										>
											Vazgeç
										</Button>
										<Button
											type="submit"
											variant={consequence.submitVariant}
											size="sm"
											disabled={isHandshaking}
										>
											{consequence.submitLabel}
										</Button>
									</div>
								</div>
							) : null}

							<div className="border-t border-border pt-5">
								<SecuritySessionKeyCard
									isSecure={isSecure}
									isHandshaking={isHandshaking}
									hasUnsavedChanges={isDirty}
									sessionKeyHex={sessionKeyHex}
									isKeyRevealed={isKeyRevealed}
									onToggleKeyRevealed={() => setIsKeyRevealed((prev) => !prev)}
									onRefreshKey={handleRefreshKey}
									handshakeCount={handshakeCount}
									lastHandshakeAt={lastHandshakeAt}
									metrics={metrics}
								/>
							</div>
						</>
					);
				}}
			</form.Subscribe>
		</form>
	);
}

function SettingsField({
	label,
	hint,
	muted = false,
	children,
}: {
	label: string;
	hint?: string;
	muted?: boolean;
	children: ReactNode;
}) {
	return (
		<div className="grid gap-1.5">
			<span
				className={cn(
					"text-sm font-medium",
					muted ? "text-muted-foreground" : "text-foreground",
				)}
			>
				{label}
			</span>
			{children}
			{hint ? (
				<p className="text-[13px] text-muted-foreground">{hint}</p>
			) : null}
		</div>
	);
}
