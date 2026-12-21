import { Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, useCallback, useMemo, useState } from "react";
import { Badge, Button, ScrollArea } from "@/components/ui";
import {
	deriveMimeTypeFromFilename,
	isImageFile,
} from "@/lib/file-classification";
import { getFileIconVisual } from "@/lib/file-visuals";
import { formatFileSize } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { StagedImageLightbox } from "../media/StagedImageLightbox";
import { getFileDescription, getFileId } from "./attachment-metadata";
import { ModifyAttachmentDialog } from "./ModifyAttachmentDialog";
import { useStagedThumbnail } from "./useStagedThumbnail";

export interface StagedAttachmentTrayProps {
	files: File[];
	onRemove: (index: number) => void;
	onModify: (index: number, modifiedFile: File) => void;
	onPreview?: (file: File) => void;
	onAfterRemove?: () => void;
}

interface StagedAttachmentCardProps {
	file: File;
	index: number;
	onModify: (index: number) => void;
	onRemove: (index: number) => void;
	onPreview?: (file: File) => void;
}

const StagedAttachmentCard = memo(function StagedAttachmentCard({
	file,
	index,
	onModify,
	onRemove,
	onPreview,
}: StagedAttachmentCardProps) {
	const reduceMotion = useReducedMotion() ?? false;
	const mimeType = deriveMimeTypeFromFilename(file.name, file.type);
	const isImage = isImageFile(file.name, file.type);
	const description = getFileDescription(file);
	const { Icon, boxClass } = getFileIconVisual(file.name, mimeType);
	const thumbnailUrl = useStagedThumbnail(file, isImage);

	return (
		<motion.div
			layout="position"
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
			animate={{ opacity: 1, scale: 1 }}
			exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
			transition={{ duration: 0.16 }}
			className="group/staged relative flex h-52 w-52 shrink-0 select-none flex-col rounded-2xl border border-border/80 bg-surface-1/90 p-2 shadow-xs sm:h-56 sm:w-56"
		>
			<div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-xl bg-surface-2/85">
				{isImage ? (
					onPreview ? (
						<button
							type="button"
							onClick={(event) => {
								event.stopPropagation();
								onPreview(file);
							}}
							aria-label={`${file.name} görselini önizle`}
							title={description ? `${file.name} — ${description}` : file.name}
							className="absolute inset-0 z-10 flex cursor-zoom-in items-center justify-center overflow-hidden rounded-xl"
						>
							{thumbnailUrl ? (
								<img
									src={thumbnailUrl}
									alt={description || file.name}
									decoding="async"
									className="size-auto max-h-full max-w-full rounded-lg object-contain"
								/>
							) : null}
						</button>
					) : (
						<div className="flex h-full w-full items-center justify-center overflow-hidden rounded-xl">
							{thumbnailUrl ? (
								<img
									src={thumbnailUrl}
									alt={description || file.name}
									decoding="async"
									className="size-auto max-h-full max-w-full rounded-lg object-contain"
								/>
							) : null}
						</div>
					)
				) : (
					<span
						className={cn(
							"flex h-16 w-16 items-center justify-center rounded-2xl border border-border/70",
							boxClass,
						)}
					>
						<Icon className="h-8 w-8" aria-hidden="true" />
					</span>
				)}

				{isImage && description ? (
					<div className="pointer-events-none absolute bottom-2 left-2 z-20">
						<Badge size="md" tone="info" pill outline>
							ALT
						</Badge>
					</div>
				) : null}

				<div className="absolute top-2 right-2 z-20 flex items-center gap-0.5 rounded-[var(--radius-control)] border border-border bg-surface-3/95 p-0.5 shadow-sm backdrop-blur-sm">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => onModify(index)}
						aria-label={`${file.name} ekini düzenle`}
						title="Düzenle"
						className="h-7 w-7 px-0 text-muted-foreground hover:text-foreground"
					>
						<Pencil className="h-3.5 w-3.5" />
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => onRemove(index)}
						aria-label={`${file.name} dosyasını kaldır`}
						title="Kaldır"
						className="h-7 w-7 px-0 text-destructive hover:bg-destructive/15 hover:text-destructive"
					>
						<Trash2 className="h-3.5 w-3.5" />
					</Button>
				</div>
			</div>

			<div className="flex w-full items-center justify-between gap-1.5 px-1 pt-2 pb-0.5 text-[13px]">
				<span
					title={file.name}
					className="min-w-0 flex-1 truncate font-medium text-foreground"
				>
					{file.name}
				</span>
				<span className="shrink-0 text-muted-foreground">
					{formatFileSize(file.size)}
				</span>
			</div>
		</motion.div>
	);
});

export const StagedAttachmentTray = memo(function StagedAttachmentTray({
	files,
	onRemove,
	onModify,
	onPreview,
	onAfterRemove,
}: StagedAttachmentTrayProps) {
	const [modifyingIndex, setModifyingIndex] = useState<number | null>(null);
	const [previewFileId, setPreviewFileId] = useState<string | null>(null);
	const hasFiles = files.length > 0;

	const imageFiles = useMemo(
		() => files.filter((file) => isImageFile(file.name, file.type)),
		[files],
	);

	const previewIndex = useMemo(() => {
		if (previewFileId === null) return null;
		const idx = imageFiles.findIndex(
			(item) => getFileId(item) === previewFileId,
		);
		return idx === -1 ? null : idx;
	}, [imageFiles, previewFileId]);

	const handlePreview = useCallback(
		(file: File) => {
			onPreview?.(file);
			setPreviewFileId(getFileId(file));
		},
		[onPreview],
	);

	const handleModifyIndex = useCallback((index: number) => {
		setModifyingIndex(index);
	}, []);

	const handleRemoveIndex = useCallback(
		(index: number) => {
			onRemove(index);
			onAfterRemove?.();
		},
		[onAfterRemove, onRemove],
	);

	const handlePreviewIndexChange = useCallback(
		(nextIndex: number | null) => {
			if (
				nextIndex === null ||
				nextIndex < 0 ||
				nextIndex >= imageFiles.length
			) {
				setPreviewFileId(null);
				return;
			}
			setPreviewFileId(getFileId(imageFiles[nextIndex]));
		},
		[imageFiles],
	);

	return (
		<>
			<div
				className={cn(
					"grid transition-[grid-template-rows,opacity] duration-200 ease-out",
					hasFiles
						? "grid-rows-[1fr] opacity-100"
						: "pointer-events-none grid-rows-[0fr] opacity-0",
				)}
			>
				<div className="overflow-hidden">
					<ScrollArea
						orientation="horizontal"
						scrollbars="none"
						fade={24}
						label="Eklenen dosyalar"
						className="px-3 pt-3 pb-1"
						viewportClassName="flex items-center gap-3"
					>
						<AnimatePresence initial={false}>
							{files.map((file, index) => (
								<StagedAttachmentCard
									key={getFileId(file)}
									file={file}
									index={index}
									onModify={handleModifyIndex}
									onRemove={handleRemoveIndex}
									onPreview={handlePreview}
								/>
							))}
						</AnimatePresence>
					</ScrollArea>
				</div>
			</div>

			<StagedImageLightbox
				images={imageFiles}
				currentIndex={previewIndex}
				onIndexChange={handlePreviewIndexChange}
			/>

			<ModifyAttachmentDialog
				open={modifyingIndex !== null}
				onOpenChange={(open) => {
					if (!open) {
						setModifyingIndex(null);
					}
				}}
				file={
					modifyingIndex !== null && modifyingIndex < files.length
						? files[modifyingIndex]
						: null
				}
				onSave={(modifiedFile) => {
					if (modifyingIndex !== null) {
						onModify(modifyingIndex, modifiedFile);
					}
					setModifyingIndex(null);
				}}
			/>
		</>
	);
});
