import { type SubmitEvent, useId, useRef, useState } from "react";
import {
	Badge,
	Button,
	Dialog,
	DialogContent,
	Input,
	ScrollArea,
} from "@/components/ui";
import {
	deriveMimeTypeFromFilename,
	isImageFile,
} from "@/lib/file-classification";
import { getFileIconVisual } from "@/lib/file-visuals";
import { formatFileSize } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
	copyFileMetadata,
	getFileDescription,
	getFileId,
	setFileDescription,
} from "./attachment-metadata";
import { useAutoResizeTextarea } from "./useAutoResizeTextarea";
import { useStagedThumbnail } from "./useStagedThumbnail";

const MAX_DESCRIPTION_LENGTH = 1000;

export interface ModifyAttachmentDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	file: File | null;
	onSave: (modifiedFile: File) => void;
}

interface ModifyAttachmentFormProps {
	file: File;
	onSave: (modifiedFile: File) => void;
	onCancel: () => void;
}

function ModifyAttachmentForm({
	file,
	onSave,
	onCancel,
}: ModifyAttachmentFormProps) {
	const [filename, setFilename] = useState(file.name);
	const [description, setDescription] = useState(() =>
		getFileDescription(file),
	);
	const [filenameError, setFilenameError] = useState("");
	const [descriptionError, setDescriptionError] = useState("");
	const altTextareaId = useId();
	const altErrorId = `${altTextareaId}-error`;
	const altTextareaRef = useRef<HTMLTextAreaElement | null>(null);
	useAutoResizeTextarea(altTextareaRef, description, null);

	const isImage = isImageFile(file.name, file.type);
	const previewUrl = useStagedThumbnail(file, isImage);

	function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		event.stopPropagation();

		const cleanName = filename.trim();
		if (!cleanName) {
			setFilenameError("Dosya adı boş bırakılamaz.");
			return;
		}
		if (isImage && description.length > MAX_DESCRIPTION_LENGTH) {
			setDescriptionError(
				`Açıklama en fazla ${MAX_DESCRIPTION_LENGTH} karakter olabilir.`,
			);
			return;
		}

		const nextMime = deriveMimeTypeFromFilename(cleanName, file.type);
		const modifiedFile = new File([file], cleanName, {
			type: nextMime,
			lastModified: file.lastModified,
		});
		setFileDescription(modifiedFile, isImage ? description : "");
		copyFileMetadata(file, modifiedFile);
		onSave(modifiedFile);
	}

	const derivedMime = deriveMimeTypeFromFilename(
		filename || file.name,
		file.type,
	);
	const { Icon, boxClass } = getFileIconVisual(
		filename || file.name,
		derivedMime,
	);

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			<div className="relative flex h-48 w-full items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-2/80 p-3 select-none">
				{isImage && previewUrl ? (
					<img
						src={previewUrl}
						alt={description.trim() || filename || file.name}
						decoding="async"
						className="size-auto max-h-full max-w-full rounded-lg object-contain"
					/>
				) : (
					<div className="flex flex-col items-center gap-2 text-muted-foreground">
						<span
							className={cn(
								"flex h-14 w-14 items-center justify-center rounded-2xl border border-border",
								boxClass,
							)}
						>
							<Icon className="h-7 w-7" aria-hidden="true" />
						</span>
						<span className="max-w-xs truncate text-[13px] text-muted-foreground">
							{derivedMime || "application/octet-stream"}
						</span>
					</div>
				)}

				<div className="absolute right-2 bottom-2 flex items-center gap-1.5">
					{isImage && description.trim().length > 0 ? (
						<Badge size="md" tone="info" pill outline>
							ALT
						</Badge>
					) : null}
					<Badge size="md" tone="neutral" pill outline>
						{formatFileSize(file.size)}
					</Badge>
				</div>
			</div>

			<Input
				label="Dosya Adı"
				value={filename}
				onChange={(event) => {
					setFilename(event.target.value);
					if (filenameError) setFilenameError("");
				}}
				error={filenameError || undefined}
				placeholder="ornek-dosya.png"
				autoFocus
			/>

			{isImage ? (
				<div className="space-y-1.5">
					<label
						htmlFor={altTextareaId}
						className="block text-sm font-medium text-foreground"
					>
						Alternatif Metin (ALT)
					</label>
					<div
						className={cn(
							"rounded-xl border bg-surface-1 transition-colors focus-within:border-border-strong",
							descriptionError ? "border-destructive" : "border-border",
						)}
					>
						<ScrollArea
							maxHeight={120}
							fade={8}
							label="Alternatif metin"
							viewportClassName="px-3 py-2 outline-none"
						>
							<textarea
								ref={altTextareaRef}
								id={altTextareaId}
								rows={3}
								value={description}
								onChange={(event) => {
									const next = event.target.value;
									setDescription(next);
									if (next.length <= MAX_DESCRIPTION_LENGTH) {
										setDescriptionError("");
									}
								}}
								maxLength={MAX_DESCRIPTION_LENGTH}
								placeholder="Ekran okuyucular için görseli kısaca açıklayın..."
								aria-invalid={Boolean(descriptionError)}
								aria-describedby={descriptionError ? altErrorId : undefined}
								className="block min-h-[72px] w-full resize-none overflow-hidden bg-transparent text-sm leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none"
							/>
						</ScrollArea>
					</div>
					{descriptionError ? (
						<p
							id={altErrorId}
							role="alert"
							className="text-[13px] text-destructive"
						>
							{descriptionError}
						</p>
					) : (
						<p className="text-[13px] text-muted-foreground">
							{description.length} / {MAX_DESCRIPTION_LENGTH} karakter
						</p>
					)}
				</div>
			) : null}

			<div className="flex items-center justify-end gap-2 pt-1">
				<Button type="button" variant="secondary" size="sm" onClick={onCancel}>
					İptal
				</Button>
				<Button type="submit" variant="primary" size="sm">
					Kaydet
				</Button>
			</div>
		</form>
	);
}

export function ModifyAttachmentDialog({
	open,
	onOpenChange,
	file,
	onSave,
}: ModifyAttachmentDialogProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			{file ? (
				<DialogContent
					title="Eki Düzenle"
					description="Göndermeden önce dosya adını veya görsel açıklamasını güncelleyin."
				>
					<ModifyAttachmentForm
						key={file ? getFileId(file) : "empty"}
						file={file}
						onSave={(modifiedFile) => {
							onSave(modifiedFile);
							onOpenChange(false);
						}}
						onCancel={() => onOpenChange(false)}
					/>
				</DialogContent>
			) : null}
		</Dialog>
	);
}
