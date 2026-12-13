import { animate, type MotionValue, useMotionValue } from "motion/react";
import {
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { motionTokens } from "@/components/arc/motion-tokens";
import {
	SEARCH_COLLAPSED_WIDTH,
	SEARCH_ENTER_EASE,
} from "./ExpandingSearchDropdown";

function getResponsiveWidths(): {
	expandedWidth: number;
	popoverWidth: number;
} {
	if (typeof window === "undefined") {
		return { expandedWidth: 256, popoverWidth: 348 };
	}
	const vw = window.innerWidth;
	const expandedWidth = vw >= 1536 ? 320 : vw >= 640 ? 256 : 210;
	const popoverWidth = Math.min(vw >= 640 ? 348 : 320, Math.max(260, vw - 24));
	return { expandedWidth, popoverWidth };
}

/** Walks offsetTop within container, ignoring CSS transforms and scroll offsets. */
function offsetWithin(node: HTMLElement, container: HTMLElement): number {
	let top = 0;
	let current: HTMLElement | null = node;
	while (current && current !== container && container.contains(current)) {
		top += current.offsetTop;
		current = current.offsetParent as HTMLElement | null;
	}
	return top;
}

export interface UseSearchBarMotionOptions {
	containerRef: RefObject<HTMLDivElement | null>;
	showExpanded: boolean;
	popoverOpen: boolean;
	activeOptionId: string | undefined;
	viewKey: string;
	reduced: boolean;
	keyboardNavRef: RefObject<boolean>;
}

export interface SearchBarMotionState {
	widths: { expandedWidth: number; popoverWidth: number };
	shellWidth: MotionValue<number>;
	highlightTravel: MotionValue<number>;
	highlightFade: MotionValue<number>;
}

export function useSearchBarMotion({
	containerRef,
	showExpanded,
	popoverOpen,
	activeOptionId,
	viewKey,
	reduced,
	keyboardNavRef,
}: UseSearchBarMotionOptions): SearchBarMotionState {
	const [widths, setWidths] = useState(getResponsiveWidths);
	const lastHighlightRef = useRef<{
		id: string;
		view: string;
		top: number;
	} | null>(null);

	const shellWidth = useMotionValue(
		showExpanded ? widths.expandedWidth : SEARCH_COLLAPSED_WIDTH,
	);
	const highlightTravel = useMotionValue(0);
	const highlightFade = useMotionValue(1);
	const prevShowExpandedRef = useRef(showExpanded);

	useEffect(() => {
		function handleResize() {
			const next = getResponsiveWidths();
			setWidths((prev) =>
				prev.expandedWidth === next.expandedWidth &&
				prev.popoverWidth === next.popoverWidth
					? prev
					: next,
			);
		}
		window.addEventListener("resize", handleResize);
		return () => window.removeEventListener("resize", handleResize);
	}, []);

	useLayoutEffect(() => {
		const goal = showExpanded ? widths.expandedWidth : SEARCH_COLLAPSED_WIDTH;
		const wasExpanded = prevShowExpandedRef.current;
		prevShowExpandedRef.current = showExpanded;

		if (reduced) {
			shellWidth.jump(goal);
			return;
		}

		if (wasExpanded !== showExpanded) {
			const controls = animate(
				shellWidth,
				goal,
				showExpanded ? motionTokens.spring.morph : motionTokens.spring.smooth,
			);
			return () => controls.stop();
		}

		if (shellWidth.isAnimating()) {
			const controls = animate(shellWidth, goal, motionTokens.spring.morph);
			return () => controls.stop();
		}
		shellWidth.jump(goal);
	}, [showExpanded, widths.expandedWidth, reduced, shellWidth]);

	useLayoutEffect(() => {
		if (!popoverOpen || !activeOptionId) {
			lastHighlightRef.current = null;
			return;
		}
		const list = containerRef.current?.querySelector<HTMLElement>(
			`[data-search-list="${viewKey}"]`,
		);
		const row = list?.querySelector<HTMLElement>(
			`[data-search-option="${CSS.escape(activeOptionId)}"]`,
		);
		if (!list || !row) {
			lastHighlightRef.current = null;
			return;
		}

		const top = offsetWithin(row, list);
		const previous = lastHighlightRef.current;
		lastHighlightRef.current = { id: activeOptionId, view: viewKey, top };

		if (previous?.id === activeOptionId && previous.view === viewKey) {
			return;
		}

		let controls: ReturnType<typeof animate> | null = null;

		if (
			previous &&
			previous.view === viewKey &&
			!reduced &&
			!keyboardNavRef.current
		) {
			const velocity = highlightTravel.getVelocity();
			highlightTravel.jump(previous.top + highlightTravel.get() - top);
			controls = animate(highlightTravel, 0, {
				...motionTokens.spring.snappy,
				velocity,
			});
		} else {
			highlightTravel.jump(0);
			if (reduced || (previous && previous.view === viewKey)) {
				highlightFade.jump(1);
			} else {
				highlightFade.jump(0);
				controls = animate(highlightFade, 1, {
					duration: motionTokens.duration.instant,
					ease: SEARCH_ENTER_EASE,
				});
			}
		}

		if (keyboardNavRef.current) {
			row.scrollIntoView({ block: "nearest" });
		}

		return () => {
			controls?.stop();
		};
	}, [
		activeOptionId,
		containerRef,
		viewKey,
		popoverOpen,
		reduced,
		highlightTravel,
		highlightFade,
		keyboardNavRef,
	]);

	return {
		widths,
		shellWidth,
		highlightTravel,
		highlightFade,
	};
}
