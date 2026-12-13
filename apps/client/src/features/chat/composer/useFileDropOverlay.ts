import { type DragEvent, useCallback, useRef, useState } from "react";
import {
	extractFilesFromDataTransfer,
	hasFilesInDataTransfer,
} from "./composer-clipboard";

export interface UseFileDropOverlayOptions {
	onFilesDropped: (files: File[]) => void;
}

export function useFileDropOverlay({
	onFilesDropped,
}: UseFileDropOverlayOptions) {
	const [isDraggingFiles, setIsDraggingFiles] = useState(false);
	const dragDepthRef = useRef(0);
	const onFilesDroppedRef = useRef(onFilesDropped);
	onFilesDroppedRef.current = onFilesDropped;

	const resetDragState = useCallback(() => {
		dragDepthRef.current = 0;
		setIsDraggingFiles(false);
	}, []);

	const handleDragEnter = useCallback((event: DragEvent<HTMLDivElement>) => {
		if (!hasFilesInDataTransfer(event.dataTransfer)) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		dragDepthRef.current += 1;
		setIsDraggingFiles(true);
	}, []);

	const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
		if (!hasFilesInDataTransfer(event.dataTransfer)) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		event.dataTransfer.dropEffect = "copy";
	}, []);

	const handleDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
		if (dragDepthRef.current === 0) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
		if (dragDepthRef.current === 0) {
			setIsDraggingFiles(false);
		}
	}, []);

	const handleDrop = useCallback(
		(event: DragEvent<HTMLDivElement>) => {
			if (!hasFilesInDataTransfer(event.dataTransfer)) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			resetDragState();
			const droppedFiles = extractFilesFromDataTransfer(event.dataTransfer);
			if (droppedFiles.length > 0) {
				onFilesDroppedRef.current(droppedFiles);
			}
		},
		[resetDragState],
	);

	const handleOverlayDrop = useCallback(
		(event: DragEvent<HTMLDivElement>) => {
			event.stopPropagation();
			resetDragState();
		},
		[resetDragState],
	);

	const handleDropzoneFiles = useCallback(
		(droppedFiles: File[]) => {
			resetDragState();
			if (droppedFiles.length > 0) {
				onFilesDroppedRef.current(droppedFiles);
			}
		},
		[resetDragState],
	);

	return {
		isDraggingFiles,
		handleDragEnter,
		handleDragOver,
		handleDragLeave,
		handleDrop,
		handleOverlayDrop,
		handleDropzoneFiles,
	};
}
