import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	type RoomPreviewResult,
} from "@kripto/protocol";
import { useNavigate } from "@tanstack/react-router";
import { Lock, Users } from "lucide-react";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import CursorGrid from "@/components/effects/CursorGrid";
import { SecurityModeBadge } from "@/components/SecurityModeBadge";
import { Badge, Button, Input, SegmentedControl } from "@/components/ui";
import { loadInitialRoomHistory } from "@/features/chat";
import {
	AvatarUploadDropzone,
	applySessionPreferences,
	completeSetup,
	ensureSessionHandshake,
	sessionStore,
} from "@/features/session";
import { AES_ENGINE_OPTIONS, KEY_EXCHANGE_OPTIONS } from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";
import { BANNER_GRADIENTS, getDefaultBanner } from "../lib/room-presets";
import { joinRoomByIdWithRelay, syncRoomsFromRelay } from "../store/room-store";
import { RoomVisibilityBadge } from "./RoomVisibilityBadge";

export interface RoomJoinGateProps {
	roomId: string;
	preview: RoomPreviewResult;
	initialCode?: string;
	onCodeChange?: (code: string) => void;
}

const SIX_DIGIT_CODE_PATTERN = /^\d{6}$/;

/**
 * Discord-style invite landing gate shown when a tab opens a room link before
 * joining, allowing per-tab identity and cryptography choices prior to entry.
 */
export function RoomJoinGate({
	roomId,
	preview,
	initialCode,
	onCodeChange,
}: RoomJoinGateProps) {
	const navigate = useNavigate();
	const initialState = sessionStore.state;

	const [codeDraft, setCodeDraft] = useState(initialCode ?? "");
	const [nameDraft, setNameDraft] = useState(initialState.displayName);
	const [avatarDraft, setAvatarDraft] = useState(initialState.avatarUrl);
	const [methodDraft, setMethodDraft] = useState<KeyExchangeMethod>(
		initialState.method,
	);
	const [aesEngineDraft, setAesEngineDraft] = useState<AesEngine>(
		initialState.aesEngine,
	);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [isJoining, setIsJoining] = useState(false);
	const lastCheckedCodeRef = useRef((initialCode ?? "").trim());

	useEffect(() => {
		const next = initialCode ?? "";
		setCodeDraft(next);
		lastCheckedCodeRef.current = next.trim();
	}, [initialCode]);

	function handleCodeDraftChange(nextValue: string) {
		setSubmitError(null);
		setCodeDraft(nextValue);
		const trimmed = nextValue.trim();
		if (
			SIX_DIGIT_CODE_PATTERN.test(trimmed) &&
			trimmed !== lastCheckedCodeRef.current
		) {
			lastCheckedCodeRef.current = trimmed;
			onCodeChange?.(trimmed);
		}
	}

	async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isJoining) {
			return;
		}

		const trimmedCode = codeDraft.trim();
		if (preview.requiresCode && !SIX_DIGIT_CODE_PATTERN.test(trimmedCode)) {
			setSubmitError("Katılım kodu 6 haneli bir sayı olmalıdır.");
			return;
		}

		setSubmitError(null);
		setIsJoining(true);
		try {
			applySessionPreferences({
				displayName: nameDraft,
				avatarUrl: avatarDraft,
				mode: "SECURE",
				method: methodDraft,
				aesEngine: aesEngineDraft,
			});
			completeSetup();

			await ensureSessionHandshake(methodDraft);

			const joinResult = await joinRoomByIdWithRelay(
				roomId,
				preview.requiresCode ? trimmedCode : undefined,
			);
			if (!joinResult.ok) {
				setSubmitError(joinResult.error);
				return;
			}

			void syncRoomsFromRelay({ preserveRoomIds: [roomId] });
			void loadInitialRoomHistory(roomId);
		} catch (error) {
			setSubmitError(
				error instanceof Error
					? error.message
					: "Odaya bağlanırken bir sorun oluştu.",
			);
		} finally {
			setIsJoining(false);
		}
	}

	const roomInfo = preview.room;
	const hasBannerImage = Boolean(roomInfo?.bannerImageUrl);
	const bannerPreset = roomInfo
		? (roomInfo.banner ?? getDefaultBanner(roomInfo.mode))
		: "amber";
	const liveCodeError =
		preview.requiresCode &&
		SIX_DIGIT_CODE_PATTERN.test(codeDraft.trim()) &&
		lastCheckedCodeRef.current === codeDraft.trim() &&
		!preview.codeValid
			? "Katılım kodu hatalı veya süresi dolmuş."
			: undefined;

	return (
		<main className="relative isolate flex min-h-0 flex-1 overflow-y-auto bg-background text-foreground">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0 z-0"
			>
				<CursorGrid
					className="h-full w-full"
					cellSize={64}
					color="#9584ff"
					gridColor="#777783"
					maxOpacity={0.22}
					fillOpacity={0.015}
					gridOpacity={0.04}
					spotlight={0.1}
					ambient={0}
					edgeFade={0}
					clickPulse={false}
					intro
				/>
			</div>

			<div className="relative z-10 mx-auto my-auto w-full max-w-2xl px-4 py-8 sm:px-6">
				<section
					aria-label="Oda daveti"
					className="overflow-hidden rounded-2xl border border-border bg-surface-1 shadow-xl"
				>
					<header
						className={cn(
							"relative flex flex-col justify-end gap-3 bg-linear-to-br px-6 py-6",
							!hasBannerImage && BANNER_GRADIENTS[bannerPreset],
						)}
					>
						{roomInfo?.bannerImageUrl ? (
							<>
								<img
									src={roomInfo.bannerImageUrl}
									alt=""
									aria-hidden="true"
									className="pointer-events-none absolute inset-0 h-full w-full object-cover"
								/>
								<div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-black/45 to-black/75" />
							</>
						) : null}

						{roomInfo ? (
							<div className="relative z-10 space-y-2.5">
								<div className="flex flex-wrap items-center gap-2">
									<SecurityModeBadge mode={roomInfo.mode} size="md" />
									<RoomVisibilityBadge
										visibility={roomInfo.visibility}
										size="md"
									/>
									<Badge
										size="md"
										tone="neutral"
										icon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
									>
										{roomInfo.memberCount} üye
									</Badge>
								</div>

								<div>
									<h1
										className={cn(
											"text-2xl font-semibold tracking-tight",
											hasBannerImage ? "text-white" : "text-foreground",
										)}
									>
										{roomInfo.name}
									</h1>
									{roomInfo.description ? (
										<p
											className={cn(
												"mt-1 text-sm leading-relaxed",
												hasBannerImage
													? "text-white/85"
													: "text-muted-foreground",
											)}
										>
											{roomInfo.description}
										</p>
									) : null}
								</div>
							</div>
						) : (
							<div className="relative z-10 space-y-2.5">
								<div className="flex flex-wrap items-center gap-2">
									<RoomVisibilityBadge visibility="private" size="md" />
									<Badge
										size="md"
										tone="warning"
										icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
									>
										Kod doğrulaması gerekli
									</Badge>
								</div>

								<div>
									<h1 className="text-2xl font-semibold tracking-tight text-foreground">
										Özel Oda Daveti
									</h1>
									<p className="mt-1 text-sm leading-relaxed text-muted-foreground">
										Oda bilgilerini görmek ve sohbete katılmak için 6 haneli
										katılım kodunu girin.
									</p>
								</div>
							</div>
						)}
					</header>

					<form onSubmit={handleSubmit} className="space-y-6 p-6">
						{preview.requiresCode ? (
							<section className="space-y-2">
								<Input
									label="Katılım Kodu"
									placeholder="Örn. 482910"
									inputMode="numeric"
									maxLength={6}
									description="Oda kurucusunun paylaştığı 6 haneli kodu girin."
									value={codeDraft}
									onChange={(event) =>
										handleCodeDraftChange(event.target.value)
									}
									error={liveCodeError}
								/>
							</section>
						) : null}

						<section className="space-y-4">
							<h2 className="text-base font-semibold text-foreground">
								Kimlik Bilgilerin
							</h2>
							<AvatarUploadDropzone
								value={avatarDraft}
								displayName={nameDraft || initialState.displayName}
								onChange={setAvatarDraft}
							/>
							<Input
								label="Kullanıcı Adı"
								value={nameDraft}
								onChange={(event) => {
									setSubmitError(null);
									setNameDraft(event.target.value);
								}}
								placeholder="Örn. Yiğit"
								autoComplete="nickname"
							/>
						</section>

						<section className="space-y-4">
							<h2 className="text-base font-semibold text-foreground">
								Şifreleme Tercihlerin
							</h2>
							<div className="space-y-2.5">
								<h3 className="text-sm font-medium text-foreground">
									Anahtar Değişimi
								</h3>
								<SegmentedControl
									label="Anahtar Değişimi Yöntemi"
									fullWidth
									value={methodDraft}
									onValueChange={(next) => {
										const matched = KEY_EXCHANGE_METHODS.find(
											(item) => item === next,
										);
										if (matched) {
											setMethodDraft(matched);
										}
									}}
									options={[...KEY_EXCHANGE_OPTIONS]}
								/>
							</div>

							<div className="space-y-2.5">
								<h3 className="text-sm font-medium text-foreground">
									AES-128-CBC Motoru
								</h3>
								<SegmentedControl
									label="AES-128-CBC Motoru"
									fullWidth
									value={aesEngineDraft}
									onValueChange={(next) => {
										const matched = AES_ENGINES.find((item) => item === next);
										if (matched) {
											setAesEngineDraft(matched);
										}
									}}
									options={[...AES_ENGINE_OPTIONS]}
								/>
							</div>
						</section>

						{submitError ? (
							<p role="alert" className="text-sm font-medium text-destructive">
								{submitError}
							</p>
						) : null}

						<div className="flex flex-col-reverse gap-2.5 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end">
							<Button
								type="button"
								variant="secondary"
								size="lg"
								disabled={isJoining}
								onClick={() => void navigate({ to: "/rooms" })}
							>
								Lobiye Dön
							</Button>
							<Button
								type="submit"
								variant="primary"
								size="lg"
								disabled={isJoining}
							>
								{isJoining ? "Bağlanılıyor..." : "Odaya Katıl"}
							</Button>
						</div>
					</form>
				</section>
			</div>
		</main>
	);
}
