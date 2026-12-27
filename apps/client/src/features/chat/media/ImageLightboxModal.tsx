import { Download, ExternalLink, Info, Radar } from "lucide-react";
import { memo, useCallback, useEffect } from "react";
import { Button, CopyButton, ScrollArea } from "@/components/ui";
import {
	touchTransferBlob,
	useTransferPreviewUrl,
	useTransferThumbnailUrl,
} from "@/features/files";
import { useResettableState } from "@/hooks";
import { formatTransferSecurityMode } from "@/lib/crypto-labels";
import { formatFileSize, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { FileTransferItem } from "@/types/domain";
import { LightboxImageStage } from "./LightboxImageStage";
import { LIGHTBOX_CAPSULE_BUTTON_CLASS, LightboxShell } from "./LightboxShell";
import { DEFAULT_ZOOM_SCALE, useLightboxControls } from "./useLightboxControls";

export interface ImageLightboxGalleryState {
	files: FileTransferItem[];
	initialIndex: number;
	senderName: string;
	timestamp: number;
}

export interface ImageLightboxModalProps {
	galleryState: ImageLightboxGalleryState | null;
	onClose: () => void;
	onDownload?: (item: FileTransferItem) => void;
	onInspect?: (transferId: string) => void;
}

interface LightboxThumbnailProps {
	file: FileTransferItem;
	index: number;
	isActive: boolean;
	onSelect: (index: number) => void;
}

const LightboxThumbnail = memo(function LightboxThumbnail({
	file,
	index,
	isActive,
	onSelect,
}: LightboxThumbnailProps) {
	const thumbUrl = useTransferThumbnailUrl(file.transferId);

	return (
		<button
			type="button"
			onClick={() => onSelect(index)}
			aria-label={`${index + 1}. görseli göster`}
			aria-current={isActive}
			className={cn(
				"h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-surface-2 p-0 outline-none transition-all focus-visible:ring-2 focus-visible:ring-primary",
				isActive
					? "ring-2 ring-white opacity-100"
					: "opacity-55 hover:opacity-100",
			)}
		>
			{thumbUrl ? (
				<img
					src={thumbUrl}
					alt={file.description || file.fileName}
					loading="lazy"
					decoding="async"
					draggable={false}
					className="h-full w-full object-cover"
				/>
			) : null}
		</button>
	);
});

export const ImageLightboxModal = memo(function ImageLightboxModal({
	galleryState,
	onClose,
	onDownload,
	onInspect,
}: ImageLightboxModalProps) {
	const isOpen = galleryState !== null && galleryState.files.length > 0;
	const files = galleryState?.files ?? [];
	const hasMultiple = files.length > 1;

	const [activeIndex, setActiveIndex] = useResettableState(
		galleryState,
		() => galleryState?.initialIndex ?? 0,
	);
	const [showDetails, setShowDetails] = useResettableState(isOpen, false);

	const safeIndex = Math.min(
		Math.max(activeIndex, 0),
		Math.max(files.length - 1, 0),
	);
	const activeFile: FileTransferItem | undefined = files[safeIndex];
	const activeTransferId = activeFile?.transferId;
	const fullResPreviewUrl = useTransferPreviewUrl(activeTransferId ?? "");
	const activeThumbUrl = useTransferThumbnailUrl(activeTransferId ?? "");
	const previewUrl = fullResPreviewUrl ?? activeThumbUrl;

	useEffect(() => {
		if (isOpen && activeTransferId) {
			touchTransferBlob(activeTransferId);
		}
	}, [activeTransferId, isOpen]);

	const [naturalSize, setNaturalSize] = useResettableState<{
		width: number;
		height: number;
	} | null>(activeTransferId, null);

	const handleEscape = useCallback(() => {
		if (showDetails) {
			setShowDetails(false);
			return;
		}
		onClose();
	}, [onClose, setShowDetails, showDetails]);

	const {
		isZoomed,
		pan,
		imageContainerRef,
		openChangeRef,
		toggleZoom,
		goPrev,
		goNext,
	} = useLightboxControls({
		isOpen,
		index: safeIndex,
		count: files.length,
		onNavigate: setActiveIndex,
		onEscape: handleEscape,
		zoomScale: DEFAULT_ZOOM_SCALE,
	});

	const openInBrowser = useCallback(() => {
		if (previewUrl) {
			window.open(previewUrl, "_blank", "noopener,noreferrer");
		}
	}, [previewUrl]);

	const description = activeFile?.description ?? "";
	const resolutionLabel = naturalSize
		? `${formatFileSize(activeFile?.sizeBytes ?? 0)} · ${naturalSize.width}×${naturalSize.height}`
		: formatFileSize(activeFile?.sizeBytes ?? 0);

	const toolbarActions = activeFile ? (
		<>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={() => onDownload?.(activeFile)}
				disabled={!onDownload}
				className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
				style={{ paddingInline: 0 }}
				aria-label="Görseli indir"
				title="İndir"
			>
				<Download className="h-5 w-5" />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={openInBrowser}
				disabled={!previewUrl}
				className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
				style={{ paddingInline: 0 }}
				aria-label="Görseli tarayıcıda aç"
				title="Tarayıcıda aç"
			>
				<ExternalLink className="h-5 w-5" />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={() => setShowDetails((previous) => !previous)}
				className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
				style={{
					paddingInline: 0,
					...(showDetails
						? {
								backgroundColor: "var(--surface-3)",
								color: "#ffffff",
							}
						: undefined),
				}}
				aria-label="Ayrıntıları göster"
				aria-pressed={showDetails}
				title="Ayrıntılar"
			>
				<Info className="h-5 w-5" />
			</Button>
		</>
	) : null;

	const toolbarOverlay =
		showDetails && activeFile ? (
			<div className="absolute top-full right-0 mt-2 w-80 max-w-[85vw] rounded-xl border border-white/10 bg-surface-1/95 p-4 text-[13px] text-white/85 shadow-2xl backdrop-blur-md">
				<dl className="flex flex-col gap-2.5">
					<div>
						<dt className="text-white/60">Dosya Adı</dt>
						<dd className="break-all">{activeFile.fileName}</dd>
					</div>
					<div>
						<dt className="text-white/60">Boyut ve Çözünürlük</dt>
						<dd>{resolutionLabel}</dd>
					</div>
					<div>
						<dt className="text-white/60">Gönderen</dt>
						<dd>
							{galleryState?.senderName} ·{" "}
							{formatTime(galleryState?.timestamp ?? 0)}
						</dd>
					</div>
					<div>
						<dt className="text-white/60">Güvenlik Modu</dt>
						<dd>
							{formatTransferSecurityMode(
								activeFile.mode,
								activeFile.aesEngine,
							)}
						</dd>
					</div>
					<div>
						<dt className="text-white/60">SHA-256</dt>
						<dd className="flex items-center justify-between gap-2">
							<span>{activeFile.sha256.slice(0, 16)}…</span>
							<CopyButton value={activeFile.sha256} label="Kopyala" iconOnly />
						</dd>
					</div>
				</dl>
				{onInspect && activeFile.status === "completed" ? (
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onClick={() => {
							onInspect(activeFile.transferId);
							onClose();
						}}
						className="mt-3 w-full"
					>
						<Radar className="h-4 w-4" />
						Çerçeveyi İncele
					</Button>
				) : null}
			</div>
		) : null;

	const filmstrip =
		hasMultiple && !isZoomed ? (
			<ScrollArea
				orientation="horizontal"
				scrollbars="none"
				fade={16}
				viewportClassName="flex items-center gap-1.5 p-0.5 outline-none"
				label="Görsel küçük resimleri"
			>
				{files.map((file, index) => (
					<LightboxThumbnail
						key={file.transferId}
						file={file}
						index={index}
						isActive={index === safeIndex}
						onSelect={setActiveIndex}
					/>
				))}
			</ScrollArea>
		) : null;

	return (
		<LightboxShell
			open={isOpen && Boolean(activeFile)}
			title={`${activeFile?.fileName ?? "Görsel"} görsel önizlemesi`}
			onClose={onClose}
			hasMultiple={hasMultiple}
			isZoomed={isZoomed}
			onToggleZoom={toggleZoom}
			onPrev={goPrev}
			onNext={goNext}
			openChangeRef={openChangeRef}
			imageContainerRef={imageContainerRef}
			stageClassName={
				hasMultiple && !isZoomed
					? "px-8 pt-20 pb-28 sm:px-14 sm:pt-24 sm:pb-32"
					: "p-8 sm:p-12 md:p-16"
			}
			toolbarActions={toolbarActions}
			toolbarOverlay={toolbarOverlay}
			filmstrip={filmstrip}
		>
			<LightboxImageStage
				previewUrl={previewUrl ?? null}
				alt={description || activeFile?.fileName || "Görsel"}
				description={description}
				isZoomed={isZoomed}
				pan={pan}
				onToggleZoom={toggleZoom}
				onImageLoad={setNaturalSize}
				onOpenInBrowser={openInBrowser}
				imageMaxClassName={
					hasMultiple
						? "max-h-[calc(100dvh-16rem)] max-w-[80vw]"
						: "max-h-[78vh] max-w-[80vw]"
				}
				captionMaxClassName="max-w-[min(80vw,36rem)]"
				emptyFallback={
					<p className="rounded-xl border border-white/10 bg-surface-1/80 px-4 py-3 text-[13px] text-white/85">
						Görsel önizlemesi hazır değil.
					</p>
				}
			/>
		</LightboxShell>
	);
});
