import {
	type MouseEvent as ReactMouseEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { useResettableState } from "@/hooks";

export const DEFAULT_ZOOM_SCALE = 2;

export interface UseLightboxControlsOptions {
	isOpen: boolean;
	index: number;
	count: number;
	onNavigate: (index: number) => void;
	onEscape: () => void;
	zoomScale?: number;
}

export interface LightboxControls {
	isZoomed: boolean;
	pan: { x: number; y: number };
	imageContainerRef: RefObject<HTMLDivElement | null>;
	openChangeRef: RefObject<{ open: boolean; at: number }>;
	toggleZoom: (event?: ReactMouseEvent) => void;
	goPrev: () => void;
	goNext: () => void;
}

/**
 * Shared zoom, pan, keyboard navigation and scroll-lock behaviour for the
 * image lightboxes. Escape is captured so Radix does not close the dialog
 * before the caller can dismiss an open detail popover.
 */
export function useLightboxControls({
	isOpen,
	index,
	count,
	onNavigate,
	onEscape,
	zoomScale = DEFAULT_ZOOM_SCALE,
}: UseLightboxControlsOptions): LightboxControls {
	const resetKey = `${isOpen ? 1 : 0}:${index}`;
	const [isZoomed, setIsZoomed] = useResettableState(resetKey, false);
	const [pan, setPan] = useResettableState(resetKey, () => ({ x: 0, y: 0 }));
	const imageContainerRef = useRef<HTMLDivElement>(null);
	const openChangeRef = useRef({ open: isOpen, at: 0 });
	const onNavigateRef = useRef(onNavigate);
	const onEscapeRef = useRef(onEscape);

	onNavigateRef.current = onNavigate;
	onEscapeRef.current = onEscape;

	useLayoutEffect(() => {
		openChangeRef.current = { open: isOpen, at: performance.now() };
	}, [isOpen]);

	useEffect(() => {
		if (!isOpen) {
			return;
		}

		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				onEscapeRef.current();
				return;
			}
			if (count <= 1) {
				return;
			}
			if (event.key === "ArrowLeft") {
				event.preventDefault();
				onNavigateRef.current((index - 1 + count) % count);
			} else if (event.key === "ArrowRight") {
				event.preventDefault();
				onNavigateRef.current((index + 1) % count);
			}
		}

		document.addEventListener("keydown", handleKeyDown, true);
		return () => {
			document.removeEventListener("keydown", handleKeyDown, true);
		};
	}, [count, index, isOpen]);

	useEffect(() => {
		if (!isOpen || !isZoomed) {
			return;
		}

		function handleMouseMove(event: MouseEvent) {
			const container = imageContainerRef.current;
			if (!container) {
				return;
			}
			const rect = container.getBoundingClientRect();
			const dx =
				(event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
			const dy =
				(event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
			const clampX = Math.max(-1, Math.min(1, dx));
			const clampY = Math.max(-1, Math.min(1, dy));
			setPan({
				x: -clampX * ((rect.width * (zoomScale - 1)) / 2),
				y: -clampY * ((rect.height * (zoomScale - 1)) / 2),
			});
		}

		window.addEventListener("mousemove", handleMouseMove, { passive: true });
		return () => {
			window.removeEventListener("mousemove", handleMouseMove);
		};
	}, [isOpen, isZoomed, setPan, zoomScale]);

	useEffect(() => {
		if (!isOpen) {
			return;
		}
		const previousOverflow = document.body.style.overflow;
		if (previousOverflow !== "hidden") {
			document.body.style.overflow = "hidden";
		}
		return () => {
			if (previousOverflow !== "hidden") {
				document.body.style.overflow = previousOverflow;
			}
		};
	}, [isOpen]);

	const goPrev = useCallback(() => {
		if (!isOpen || count <= 1) return;
		onNavigateRef.current((index - 1 + count) % count);
	}, [count, index, isOpen]);

	const goNext = useCallback(() => {
		if (!isOpen || count <= 1) return;
		onNavigateRef.current((index + 1) % count);
	}, [count, index, isOpen]);

	const toggleZoom = useCallback(
		(event?: ReactMouseEvent) => {
			event?.stopPropagation();
			setIsZoomed((previous) => {
				if (previous) {
					setPan({ x: 0, y: 0 });
				}
				return !previous;
			});
		},
		[setIsZoomed, setPan],
	);

	return {
		isZoomed,
		pan,
		imageContainerRef,
		openChangeRef,
		toggleZoom,
		goPrev,
		goNext,
	};
}
