import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	type RoomPreviewResult,
} from "@kripto/protocol";
import { useNavigate } from "@tanstack/react-router";
import {
	Camera,
	ChevronDown,
	Loader2,
	Lock,
	ShieldAlert,
	ShieldCheck,
	SlidersHorizontal,
	Users,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
	type SubmitEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import CursorGrid from "@/components/effects/CursorGrid";
import { SecurityModeBadge } from "@/components/SecurityModeBadge";
import {
	Avatar,
	Badge,
	Button,
	Input,
	SegmentedControl,
} from "@/components/ui";
import { loadInitialRoomHistory } from "@/features/chat";
import {
	applySessionPreferences,
	completeSetup,
	ensureSessionHandshake,
	processAndCompressAvatar,
	sessionStore,
} from "@/features/session";
import { useImageUpload } from "@/hooks";
import {
	AES_ENGINE_LABELS,
	AES_ENGINE_OPTIONS,
	KEY_EXCHANGE_OPTIONS,
	KEY_EXCHANGE_SPECS,
} from "@/lib/crypto-labels";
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
 * Compact, Discord-style centered invite card for joining a room from a shared link.
 * Identity and cryptography choices remain adjustable per tab without cluttering the invite.
 */
export function RoomJoinGate({
	roomId,
	preview,
	initialCode,
	onCodeChange,
}: RoomJoinGateProps) {
	const navigate = useNavigate();
	const reduceMotion = useReducedMotion() ?? false;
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
	const [isSettingsOpen, setIsSettingsOpen] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [isJoining, setIsJoining] = useState(false);
	const lastCheckedCodeRef = useRef((initialCode ?? "").trim());

	useEffect(() => {
		const next = initialCode ?? "";
		setCodeDraft(next);
		lastCheckedCodeRef.current = next.trim();
	}, [initialCode]);

	const handleAvatarSuccess = useCallback(
		(result: { dataUrl: string }) => setAvatarDraft(result.dataUrl),
		[],
	);
	const clearAvatar = useCallback(() => setAvatarDraft(""), []);

	const {
		fileInputRef,
		isProcessing: isAvatarProcessing,
		error: avatarError,
		handleInputChange: handleAvatarInputChange,
		handleClear: handleRemoveAvatar,
		openPicker: openAvatarPicker,
	} = useImageUpload({
		compress: processAndCompressAvatar,
		onSuccess: handleAvatarSuccess,
		onClear: clearAvatar,
		disabled: isJoining,
		fallbackError: "Profil fotoğrafı işlenemedi.",
	});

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

	const selectedSpec = KEY_EXCHANGE_SPECS[methodDraft];

	return (
		<div className="relative isolate flex min-h-0 flex-1 overflow-y-auto bg-background text-foreground">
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

			<div className="relative z-10 mx-auto my-auto flex w-full max-w-md flex-col items-center gap-3 px-4 py-8">
				<section
					aria-label="Oda daveti"
					className="w-full overflow-hidden rounded-2xl border border-border/80 bg-surface-1 shadow-2xl"
				>
					<div
						className={cn(
							"relative h-28 w-full bg-linear-to-br",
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
								<div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-black/25 to-black/60" />
							</>
						) : null}
					</div>

					<div className="relative z-10 -mt-8 flex justify-center">
						<span className="flex size-16 items-center justify-center rounded-2xl border-4 border-surface-1 bg-surface-2 shadow-md">
							{!roomInfo ? (
								<Lock className="h-7 w-7 text-warning" aria-hidden="true" />
							) : roomInfo.mode === "SECURE" ? (
								<ShieldCheck
									className="h-7 w-7 text-success"
									aria-hidden="true"
								/>
							) : (
								<ShieldAlert
									className="h-7 w-7 text-warning"
									aria-hidden="true"
								/>
							)}
						</span>
					</div>

					<header className="px-6 pt-3 text-center">
						<p className="text-sm text-muted-foreground">
							{roomInfo
								? "Bir odaya davet edildin"
								: "Özel odaya davet edildin"}
						</p>
						<h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
							{roomInfo ? roomInfo.name : "Özel Oda Daveti"}
						</h1>
						<p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
							{roomInfo
								? (roomInfo.description ??
									"Görüşmeye katılmak için adını ve bağlantı tercihini seç.")
								: "Oda bilgilerini görmek ve katılmak için 6 haneli katılım kodunu girin."}
						</p>

						<div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
							{roomInfo ? (
								<>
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
								</>
							) : (
								<>
									<RoomVisibilityBadge visibility="private" size="md" />
									<Badge
										size="md"
										tone="warning"
										icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
									>
										6 haneli kod gerekli
									</Badge>
								</>
							)}
						</div>
					</header>

					<form onSubmit={handleSubmit} className="space-y-4 px-6 pt-5 pb-6">
						{preview.requiresCode ? (
							<Input
								label="Katılım Kodu"
								placeholder="Örn. 482910"
								inputMode="numeric"
								maxLength={6}
								description="Oda kurucusunun paylaştığı 6 haneli kodu girin."
								value={codeDraft}
								onChange={(event) => handleCodeDraftChange(event.target.value)}
								error={liveCodeError}
							/>
						) : null}

						<div className="space-y-2">
							<input
								ref={fileInputRef}
								type="file"
								accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
								className="hidden"
								disabled={isJoining || isAvatarProcessing}
								onChange={handleAvatarInputChange}
							/>

							<div className="flex items-end gap-3">
								<button
									type="button"
									onClick={openAvatarPicker}
									disabled={isJoining || isAvatarProcessing}
									aria-label="Profil fotoğrafı seç"
									title="Profil fotoğrafı seç"
									className="group relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
								>
									<Avatar
										name={nameDraft || initialState.displayName}
										src={avatarDraft || undefined}
										size="lg"
									/>
									<span
										aria-hidden="true"
										className={cn(
											"pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white transition-opacity",
											isAvatarProcessing
												? "opacity-100"
												: "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
										)}
									>
										{isAvatarProcessing ? (
											<Loader2 className="h-4 w-4 animate-spin" />
										) : (
											<Camera className="h-4 w-4" />
										)}
									</span>
								</button>

								<div className="min-w-0 flex-1">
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
								</div>
							</div>

							{avatarError ? (
								<p role="alert" className="text-sm text-destructive">
									{avatarError}
								</p>
							) : null}
						</div>

						<div className="overflow-hidden rounded-xl border border-border/80 bg-surface-2/50">
							<div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
								<div className="flex min-w-0 items-center gap-2 text-[13px]">
									<SlidersHorizontal
										className="h-4 w-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<span className="truncate font-medium text-foreground">
										{selectedSpec.shortLabel} ·{" "}
										{AES_ENGINE_LABELS[aesEngineDraft]}
									</span>
								</div>

								<Button
									type="button"
									variant="ghost"
									size="sm"
									aria-expanded={isSettingsOpen}
									onClick={() => setIsSettingsOpen((prev) => !prev)}
								>
									<span>{isSettingsOpen ? "Kapat" : "Değiştir"}</span>
									<ChevronDown
										className={cn(
											"h-4 w-4 transition-transform duration-150",
											isSettingsOpen && "rotate-180",
										)}
										aria-hidden="true"
									/>
								</Button>
							</div>

							<AnimatePresence initial={false}>
								{isSettingsOpen ? (
									<motion.div
										key="join-crypto-settings"
										initial={
											reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }
										}
										animate={
											reduceMotion
												? { opacity: 1 }
												: { height: "auto", opacity: 1 }
										}
										exit={
											reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }
										}
										transition={
											reduceMotion
												? { duration: motionTokens.duration.instant }
												: {
														height: motionTokens.spring.smooth,
														opacity: { duration: motionTokens.duration.fast },
													}
										}
										className="overflow-hidden"
									>
										<div className="space-y-4 border-t border-border/70 px-3.5 py-3.5">
											<div className="space-y-2">
												<p className="text-[13px] font-medium text-foreground">
													Anahtar Değişimi
												</p>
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
												<p className="text-[13px] leading-relaxed text-muted-foreground">
													{selectedSpec.summary}
												</p>
											</div>

											<div className="space-y-2">
												<p className="text-[13px] font-medium text-foreground">
													AES-128-CBC Motoru
												</p>
												<SegmentedControl
													label="AES-128-CBC Motoru"
													fullWidth
													value={aesEngineDraft}
													onValueChange={(next) => {
														const matched = AES_ENGINES.find(
															(item) => item === next,
														);
														if (matched) {
															setAesEngineDraft(matched);
														}
													}}
													options={[...AES_ENGINE_OPTIONS]}
												/>
											</div>

											{avatarDraft ? (
												<div className="pt-0.5">
													<Button
														type="button"
														variant="ghost"
														size="sm"
														disabled={isJoining || isAvatarProcessing}
														onClick={handleRemoveAvatar}
													>
														Profil fotoğrafını kaldır
													</Button>
												</div>
											) : null}
										</div>
									</motion.div>
								) : null}
							</AnimatePresence>
						</div>

						{submitError ? (
							<p role="alert" className="text-sm font-medium text-destructive">
								{submitError}
							</p>
						) : null}

						<Button
							type="submit"
							variant="primary"
							size="lg"
							loading={isJoining}
							className="w-full"
						>
							Odaya Katıl
						</Button>
					</form>
				</section>

				<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={isJoining}
					onClick={() => void navigate({ to: "/rooms" })}
				>
					Lobiye dön
				</Button>
			</div>
		</div>
	);
}
