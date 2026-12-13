import type { SecurityMode } from "@kripto/protocol";
import { useSelector } from "@tanstack/react-store";
import {
	ArrowUp,
	Check,
	ChevronUp,
	Lock,
	Paperclip,
	ShieldAlert,
	ShieldCheck,
} from "lucide-react";
import {
	type ChangeEvent,
	type ClipboardEvent,
	type KeyboardEvent,
	type Ref,
	type SubmitEvent,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { Button, ScrollArea } from "@/components/ui";
import { sessionStore, setAesEngine } from "@/features/session";
import { useDismissibleLayer } from "@/hooks";
import {
	AES_ENGINE_LABELS,
	SECURITY_MODE_SHORT_LABELS,
} from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";
import { chatUiStore, updateChatRoomUi } from "../store/chat-ui-store";
import { ComposerErrorBanner } from "./ComposerErrorBanner";
import { extractFilesFromDataTransfer } from "./composer-clipboard";
import {
	type ComposerEncryptionOption,
	followEnginePreference,
	resolveRoomEncryption,
} from "./composer-encryption";
import { validateIncomingFiles } from "./composer-validation";
import { StagedAttachmentTray } from "./StagedAttachmentTray";
import { useAutoResizeTextarea } from "./useAutoResizeTextarea";

export interface ChatComposerHandle {
	stageFiles: (files: File[]) => void;
	focus: () => void;
}

export interface ChatComposerSubmitPayload {
	text: string;
	files: File[];
	encryption: ComposerEncryptionOption;
}

export interface ChatComposerProps {
	roomId: string;
	onSubmit: (payload: ChatComposerSubmitPayload) => void;
	roomPolicy?: SecurityMode;
	defaultEncryption?: ComposerEncryptionOption;
	placeholder?: string;
	disabled?: boolean;
	className?: string;
	ref?: Ref<ChatComposerHandle>;
}

const ENCRYPTION_OPTIONS: Array<{
	value: ComposerEncryptionOption;
	label: string;
	description: string;
}> = [
	{
		value: "LIBRARY",
		label: AES_ENGINE_LABELS.LIBRARY,
		description: "WebCrypto AES-128-CBC",
	},
	{
		value: "MANUAL",
		label: AES_ENGINE_LABELS.MANUAL,
		description: "Özel AES-128-CBC",
	},
	{
		value: "NONE",
		label: SECURITY_MODE_SHORT_LABELS.INSECURE,
		description: "Düz metin (güvensiz)",
	},
];

const EMPTY_FILES: File[] = [];

export function ChatComposer({
	roomId,
	onSubmit,
	roomPolicy,
	defaultEncryption,
	placeholder = "Mesaj yazın veya dosya ekleyin...",
	disabled = false,
	className,
	ref,
}: ChatComposerProps) {
	const sessionEngine = useSelector(sessionStore, (state) => state.aesEngine);
	const draft = useSelector(
		chatUiStore,
		(state) => state.rooms[roomId]?.draft ?? "",
	);
	const attachedFiles = useSelector(
		chatUiStore,
		(state) => state.rooms[roomId]?.attachedFiles ?? EMPTY_FILES,
	);
	const isPolicyLockedSecure = roomPolicy === "SECURE";
	const [encryption, setEncryption] = useState<ComposerEncryptionOption>(() => {
		const initial = defaultEncryption ?? sessionEngine;
		return roomPolicy === "SECURE" && initial === "NONE"
			? sessionEngine
			: initial;
	});
	const [menuOpen, setMenuOpen] = useState(false);
	const [fileError, setFileError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const textareaRef = useRef<HTMLTextAreaElement | null>(null);
	const menuRef = useRef<HTMLDivElement | null>(null);

	const isMultiline = useAutoResizeTextarea(textareaRef, draft, null);

	useEffect(() => {
		if (!defaultEncryption) {
			return;
		}
		setEncryption(defaultEncryption);
	}, [defaultEncryption]);

	useEffect(() => {
		setEncryption((current) => followEnginePreference(current, sessionEngine));
	}, [sessionEngine]);

	useDismissibleLayer({
		open: menuOpen,
		onClose: () => setMenuOpen(false),
		refs: [menuRef],
	});

	const canSend =
		!disabled && (draft.trim().length > 0 || attachedFiles.length > 0);
	const effectiveEncryption = resolveRoomEncryption(
		encryption,
		roomPolicy,
		sessionEngine,
	);

	const setDraft = useCallback(
		(value: string) =>
			updateChatRoomUi(roomId, (state) => ({ ...state, draft: value })),
		[roomId],
	);
	const setAttachedFiles = useCallback(
		(files: File[]) =>
			updateChatRoomUi(roomId, (state) => ({
				...state,
				attachedFiles: files,
			})),
		[roomId],
	);

	function submitCurrent() {
		if (!canSend) {
			return;
		}
		onSubmit({
			text: draft.trim(),
			files: attachedFiles,
			encryption: effectiveEncryption,
		});
		setDraft("");
		setAttachedFiles([]);
		setFileError(null);
	}

	function handleFormSubmit(event: SubmitEvent<HTMLFormElement>) {
		if (event.target !== event.currentTarget) {
			return;
		}
		event.preventDefault();
		submitCurrent();
	}

	function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			submitCurrent();
		}
	}

	const stageFiles = useCallback(
		(files: File[]) => {
			if (files.length === 0) {
				return;
			}
			const { accepted, errors } = validateIncomingFiles(
				files,
				attachedFiles.length,
			);
			if (errors.length > 0) {
				setFileError(errors[0] ?? null);
			} else {
				setFileError(null);
			}
			if (accepted.length > 0) {
				setAttachedFiles([...attachedFiles, ...accepted]);
			}
		},
		[attachedFiles, setAttachedFiles],
	);

	useImperativeHandle(
		ref,
		() => ({
			stageFiles,
			focus: () => {
				textareaRef.current?.focus();
			},
		}),
		[stageFiles],
	);

	function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
		const selected = event.target.files ? Array.from(event.target.files) : [];
		stageFiles(selected);
		event.target.value = "";
	}

	function handlePaste(event: ClipboardEvent<HTMLFormElement>) {
		if (disabled) {
			return;
		}
		const pastedFiles = extractFilesFromDataTransfer(event.clipboardData);
		if (pastedFiles.length > 0) {
			event.preventDefault();
			stageFiles(pastedFiles);
		}
	}

	function handleRemoveFile(index: number) {
		setAttachedFiles(attachedFiles.filter((_, idx) => idx !== index));
		setFileError(null);
	}

	function handleModifyFile(index: number, modifiedFile: File) {
		setAttachedFiles(
			attachedFiles.map((item, idx) => (idx === index ? modifiedFile : item)),
		);
	}

	function handleSelectEncryption(option: ComposerEncryptionOption) {
		if (isPolicyLockedSecure && option === "NONE") {
			return;
		}
		setEncryption(option);
		if (option !== "NONE") {
			setAesEngine(option);
		}
		setMenuOpen(false);
	}

	const selectedOption =
		ENCRYPTION_OPTIONS.find((item) => item.value === effectiveEncryption) ??
		ENCRYPTION_OPTIONS[0];
	const isInsecure = effectiveEncryption === "NONE";

	return (
		<div className={cn("flex flex-col", className)}>
			<ComposerErrorBanner
				error={fileError}
				onDismiss={() => setFileError(null)}
			/>
			<form
				onSubmit={handleFormSubmit}
				onPaste={handlePaste}
				className="@container flex min-h-[60px] flex-col justify-center rounded-2xl border border-border/80 bg-surface-3/55 shadow-xl backdrop-blur-xl transition-colors focus-within:border-border-strong"
			>
				<input
					ref={fileInputRef}
					type="file"
					multiple
					className="hidden"
					onChange={handleFileChange}
					disabled={disabled}
				/>

				<StagedAttachmentTray
					files={attachedFiles}
					onRemove={handleRemoveFile}
					onModify={handleModifyFile}
					onAfterRemove={() => textareaRef.current?.focus()}
				/>

				<div
					className={cn(
						"grid w-full transition-[grid-template-columns,gap,padding] duration-150 ease-out",
						isMultiline
							? "grid-cols-[1fr_auto] [grid-template-areas:'input_input'_'attach_send'] gap-y-2 px-3 pt-2.5 pb-2 @[480px]:grid-cols-[auto_1fr_auto] @[480px]:[grid-template-areas:'attach_input_send'] @[480px]:items-end @[480px]:gap-2 @[480px]:px-2.5 @[480px]:py-2"
							: "grid-cols-[auto_1fr_auto] [grid-template-areas:'attach_input_send'] items-center gap-2 px-2.5 py-2",
					)}
				>
					<div className="[grid-area:attach] flex items-center justify-self-start">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={disabled}
							onClick={() => fileInputRef.current?.click()}
							title="Dosya Ekle"
							aria-label="Dosya Ekle"
							className="h-9 w-9 shrink-0 rounded-xl px-0"
						>
							<Paperclip className="h-4 w-4" />
						</Button>
					</div>

					<ScrollArea
						maxHeight={160}
						fade={10}
						className="[grid-area:input] min-w-0"
						viewportClassName="pr-2 outline-none"
					>
						<textarea
							ref={textareaRef}
							rows={1}
							value={draft}
							disabled={disabled}
							onKeyDown={handleKeyDown}
							onChange={(event) => setDraft(event.target.value)}
							placeholder={placeholder}
							aria-label="Mesaj metni"
							className={cn(
								"block w-full min-w-0 resize-none overflow-hidden bg-transparent text-sm leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50",
								isMultiline
									? "min-h-9 px-1 py-1 @[480px]:px-1.5 @[480px]:py-1.5"
									: "h-9 min-h-9 px-1.5 py-1.5",
							)}
						/>
					</ScrollArea>

					<div className="[grid-area:send] flex items-center gap-1.5 justify-self-end">
						<div ref={menuRef} className="relative">
							<Button
								type="button"
								variant={isInsecure ? "warning" : "secondary"}
								size="sm"
								disabled={disabled}
								onClick={() => setMenuOpen((previous) => !previous)}
								aria-expanded={menuOpen}
								aria-haspopup="menu"
								aria-label={`Şifreleme algoritması: ${selectedOption.label}`}
								title={`Şifreleme: ${selectedOption.label}`}
								className="h-9 gap-1.5 px-2.5 text-[13px]"
							>
								{isInsecure ? (
									<ShieldAlert className="h-3.5 w-3.5 shrink-0" />
								) : (
									<ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" />
								)}
								<span className="hidden @[520px]:inline">
									{selectedOption.label}
								</span>
								<ChevronUp
									className={cn(
										"h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150",
										menuOpen && "rotate-180",
									)}
								/>
							</Button>

							{menuOpen ? (
								<div
									role="menu"
									aria-label="Mesaj şifreleme seçeneği"
									className="absolute right-0 bottom-full z-30 mb-2 w-64 space-y-0.5 rounded-xl border border-border bg-surface-3 p-1.5 shadow-xl"
								>
									{ENCRYPTION_OPTIONS.map((option) => {
										const isSelected = option.value === effectiveEncryption;
										const optionInsecure = option.value === "NONE";
										const isLockedOption =
											optionInsecure && isPolicyLockedSecure;
										const description = isLockedOption
											? "Oda politikası gereği kilitli (AES-128 zorunlu)"
											: option.description;
										return (
											<button
												key={option.value}
												type="button"
												role="menuitemradio"
												aria-checked={isSelected}
												disabled={isLockedOption}
												onClick={() => handleSelectEncryption(option.value)}
												className={cn(
													"flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors",
													isLockedOption
														? "cursor-not-allowed opacity-55"
														: "hover:bg-surface-4",
													isSelected && !isLockedOption && "bg-surface-4/70",
												)}
											>
												<span className="flex min-w-0 items-center gap-2">
													{isLockedOption ? (
														<Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
													) : optionInsecure ? (
														<ShieldAlert className="h-4 w-4 shrink-0 text-warning" />
													) : (
														<ShieldCheck className="h-4 w-4 shrink-0 text-success" />
													)}
													<span className="min-w-0">
														<span className="block truncate text-sm font-medium text-foreground">
															{option.label}
														</span>
														<span
															className={cn(
																"block text-[13px] text-muted-foreground",
																isLockedOption
																	? "whitespace-normal leading-snug"
																	: "truncate",
															)}
														>
															{description}
														</span>
													</span>
												</span>
												{isSelected ? (
													<Check className="h-4 w-4 shrink-0 text-primary" />
												) : null}
											</button>
										);
									})}
								</div>
							) : null}
						</div>

						<Button
							type="submit"
							variant="primary"
							size="sm"
							disabled={!canSend}
							title="Gönder"
							aria-label="Gönder"
							className="h-9 w-9 shrink-0 rounded-full px-0"
						>
							<ArrowUp className="h-4 w-4" />
						</Button>
					</div>
				</div>
			</form>
		</div>
	);
}
