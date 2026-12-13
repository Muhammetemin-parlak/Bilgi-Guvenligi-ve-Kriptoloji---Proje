import { useCallback } from "react";
import { useObjectUrl } from "@/hooks";
import { getFileDescription } from "../composer/attachment-metadata";
import { LightboxImageStage } from "./LightboxImageStage";
import { LightboxShell } from "./LightboxShell";
import { DEFAULT_ZOOM_SCALE, useLightboxControls } from "./useLightboxControls";

export interface StagedImageLightboxProps {
	images: File[];
	currentIndex: number | null;
	onIndexChange: (index: number | null) => void;
}

export function StagedImageLightbox({
	images,
	currentIndex,
	onIndexChange,
}: StagedImageLightboxProps) {
	const isOpen =
		currentIndex !== null && currentIndex >= 0 && currentIndex < images.length;
	const currentFile = isOpen ? images[currentIndex] : null;
	const hasMultiple = images.length > 1;
	const safeIndex = currentIndex ?? 0;

	const previewUrl = useObjectUrl(currentFile, isOpen);

	const handleClose = useCallback(() => {
		onIndexChange(null);
	}, [onIndexChange]);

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
		count: images.length,
		onNavigate: onIndexChange,
		onEscape: handleClose,
		zoomScale: DEFAULT_ZOOM_SCALE,
	});

	const description = currentFile ? getFileDescription(currentFile) : "";

	return (
		<LightboxShell
			open={isOpen}
			title={`${currentFile?.name ?? "Görsel"} görsel önizlemesi`}
			onClose={handleClose}
			hasMultiple={hasMultiple}
			isZoomed={isZoomed}
			onToggleZoom={toggleZoom}
			onPrev={goPrev}
			onNext={goNext}
			openChangeRef={openChangeRef}
			imageContainerRef={imageContainerRef}
		>
			<LightboxImageStage
				previewUrl={previewUrl}
				alt={description || currentFile?.name || "Görsel"}
				description={description}
				isZoomed={isZoomed}
				pan={pan}
				onToggleZoom={toggleZoom}
				footerMeta={
					hasMultiple && currentIndex !== null ? (
						<span className="text-[13px] text-white/60">
							{currentIndex + 1} / {images.length}
						</span>
					) : null
				}
			/>
		</LightboxShell>
	);
}
