import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

export interface UseResizeObserverOptions {
	enabled?: boolean;
	layout?: boolean;
	fireImmediately?: boolean;
}

/**
 * Observes size changes on an element ref via `ResizeObserver` with SSR/test
 * safety and a ref-stabilized callback.
 */
export function useResizeObserver<T extends Element>(
	ref: RefObject<T | null>,
	onResize: (target: T, entry?: ResizeObserverEntry) => void,
	options: UseResizeObserverOptions = {},
): void {
	const { enabled = true, layout = false, fireImmediately = false } = options;
	const onResizeRef = useRef(onResize);
	onResizeRef.current = onResize;

	const useTargetedEffect = layout ? useLayoutEffect : useEffect;

	useTargetedEffect(() => {
		if (!enabled) {
			return;
		}
		const element = ref.current;
		if (!element) {
			return;
		}
		if (fireImmediately) {
			onResizeRef.current(element);
		}
		if (typeof ResizeObserver === "undefined") {
			return;
		}
		const observer = new ResizeObserver((entries) => {
			onResizeRef.current(element, entries[0]);
		});
		observer.observe(element);
		return () => {
			observer.disconnect();
		};
	}, [enabled, fireImmediately, ref]);
}
