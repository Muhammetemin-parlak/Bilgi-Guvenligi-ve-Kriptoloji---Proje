import { type RefObject, useEffect, useRef } from "react";

export interface UseDismissibleLayerOptions {
	open: boolean;
	onClose: () => void;
	refs: ReadonlyArray<RefObject<HTMLElement | null>>;
	closeOnEscape?: boolean;
}

/**
 * Closes a layer on outside mousedown (outside every ref) and optionally on
 * Escape. Listeners are attached only while `open` is true.
 */
export function useDismissibleLayer({
	open,
	onClose,
	refs,
	closeOnEscape = true,
}: UseDismissibleLayerOptions): void {
	const onCloseRef = useRef(onClose);
	const refsRef = useRef(refs);
	onCloseRef.current = onClose;
	refsRef.current = refs;

	useEffect(() => {
		if (!open) {
			return;
		}
		const handleMouseDown = (event: MouseEvent) => {
			const target = event.target;
			if (!(target instanceof Node)) {
				return;
			}
			const isInside = refsRef.current.some((ref) =>
				ref.current?.contains(target),
			);
			if (!isInside) {
				onCloseRef.current();
			}
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onCloseRef.current();
			}
		};
		document.addEventListener("mousedown", handleMouseDown);
		if (closeOnEscape) {
			document.addEventListener("keydown", handleKeyDown);
		}
		return () => {
			document.removeEventListener("mousedown", handleMouseDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [open, closeOnEscape]);
}
