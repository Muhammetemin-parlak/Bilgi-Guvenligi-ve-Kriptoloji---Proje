import type {
	AesEngine,
	KeyExchangeMethod,
	RoomPreviewResult,
} from "@kripto/protocol";
import { useNavigate } from "@tanstack/react-router";
import { type SubmitEvent, useId, useState } from "react";
import { BackdropCursorGrid } from "@/components/shared/BackdropCursorGrid";
import { Button, Input, ScrollArea } from "@/components/ui";
import {
	AvatarUploadDropzone,
	applySessionPreferences,
	completeSetup,
	ensureSessionHandshake,
	sessionStore,
	validateDisplayName,
} from "@/features/session";
import { useResettableState } from "@/hooks";
import { joinRoomByIdWithRelay, syncRoomsFromRelay } from "../store/room-store";
import { JoinCryptoSettings } from "./JoinCryptoSettings";
import { RoomInviteHeader } from "./RoomInviteHeader";

export interface RoomJoinGateProps {
	roomId: string;
	preview: RoomPreviewResult;
	initialCode?: string;
	isCheckingCode?: boolean;
	onCodeChange?: (code: string) => void;
}

const SIX_DIGIT_CODE_PATTERN = /^\d{6}$/;

/**
 * Centered invite card over BackdropCursorGrid with a banner showcase,
 * collapsible cryptography settings, an internal ScrollArea, and a pinned
 * action footer so expanding settings never triggers page-level scrolling.
 */
export function RoomJoinGate({
	roomId,
	preview,
	initialCode,
	isCheckingCode = false,
	onCodeChange,
}: RoomJoinGateProps) {
	const navigate = useNavigate();
	const inviteHeadingId = useId();
	const initialState = sessionStore.state;
	const codeResetKey = initialCode ?? "";

	const [codeDraft, setCodeDraft] = useResettableState(
		codeResetKey,
		codeResetKey,
	);
	const [codeError, setCodeError] = useResettableState<string | null>(
		codeResetKey,
		null,
	);
	const [lastCheckedCode, setLastCheckedCode] = useResettableState(
		codeResetKey,
		codeResetKey.trim(),
	);
	const [nameDraft, setNameDraft] = useState(initialState.displayName);
	const [avatarDraft, setAvatarDraft] = useState(initialState.avatarUrl);
	const [methodDraft, setMethodDraft] = useState<KeyExchangeMethod>(
		initialState.method,
	);
	const [aesEngineDraft, setAesEngineDraft] = useState<AesEngine>(
		initialState.aesEngine,
	);
	const [nameError, setNameError] = useState<string | null>(null);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [isJoining, setIsJoining] = useState(false);

	function handleCodeDraftChange(nextValue: string) {
		setCodeError(null);
		setSubmitError(null);
		setCodeDraft(nextValue);
		const trimmed = nextValue.trim();
		if (SIX_DIGIT_CODE_PATTERN.test(trimmed) && trimmed !== lastCheckedCode) {
			setLastCheckedCode(trimmed);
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
			setCodeError("Katılım kodu 6 haneli bir sayı olmalıdır.");
			return;
		}

		const nameValidationError = validateDisplayName(nameDraft);
		if (nameValidationError) {
			setNameError(nameValidationError);
			return;
		}

		setCodeError(null);
		setNameError(null);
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

	const liveCodeError =
		!isCheckingCode &&
		preview.requiresCode &&
		SIX_DIGIT_CODE_PATTERN.test(codeDraft.trim()) &&
		lastCheckedCode === codeDraft.trim() &&
		!preview.codeValid
			? "Katılım kodu hatalı veya süresi dolmuş."
			: undefined;

	return (
		<div className="relative isolate flex h-full min-h-0 flex-1 items-center justify-center overflow-hidden bg-background p-4 text-foreground sm:p-6">
			<BackdropCursorGrid />

			<section
				aria-labelledby={inviteHeadingId}
				className="relative z-10 flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border/80 bg-surface-1 shadow-2xl"
			>
				<form
					onSubmit={handleSubmit}
					className="flex min-h-0 flex-auto flex-col"
				>
					<ScrollArea
						className="min-h-0 flex-auto"
						fade={18}
						label="Oda daveti ve katılım ayarları"
					>
						<div>
							<RoomInviteHeader
								headingId={inviteHeadingId}
								roomInfo={preview.room}
							/>

							<div className="space-y-4 px-6 py-5">
								{preview.requiresCode ? (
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
										error={codeError ?? liveCodeError}
										disabled={isJoining}
									/>
								) : null}

								<AvatarUploadDropzone
									layout="inline"
									value={avatarDraft}
									displayName={nameDraft || initialState.displayName}
									onChange={setAvatarDraft}
									disabled={isJoining}
								>
									<Input
										label="Kullanıcı Adı"
										value={nameDraft}
										onChange={(event) => {
											if (nameError) {
												setNameError(null);
											}
											setSubmitError(null);
											setNameDraft(event.target.value);
										}}
										error={nameError ?? undefined}
										placeholder="Örn. Yiğit"
										autoComplete="nickname"
										disabled={isJoining}
									/>
								</AvatarUploadDropzone>

								<JoinCryptoSettings
									method={methodDraft}
									aesEngine={aesEngineDraft}
									onMethodChange={setMethodDraft}
									onAesEngineChange={setAesEngineDraft}
								/>

								{submitError ? (
									<p
										role="alert"
										className="text-sm font-medium text-destructive"
									>
										{submitError}
									</p>
								) : null}
							</div>
						</div>
					</ScrollArea>

					<div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/70 bg-surface-2/35 px-6 py-4">
						<Button
							type="button"
							variant="ghost"
							size="md"
							disabled={isJoining}
							onClick={() => void navigate({ to: "/rooms" })}
							className="text-muted-foreground hover:text-foreground"
						>
							Lobiye dön
						</Button>
						<Button
							type="submit"
							variant="primary"
							size="md"
							loading={isJoining}
						>
							Odaya Katıl
						</Button>
					</div>
				</form>
			</section>
		</div>
	);
}
