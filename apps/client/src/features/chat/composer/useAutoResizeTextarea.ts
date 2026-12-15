import { type RefObject, useLayoutEffect, useState } from "react";

const DEFAULT_MAX_HEIGHT = 160;
const DEFAULT_SINGLE_LINE_THRESHOLD = 44;
const MULTILINE_HYSTERESIS_LENGTH = 24;

/**
 * Grows a textarea to fit its content before paint and reports whether the
 * composer should switch to its multiline layout.
 */
export function useAutoResizeTextarea(
	textareaRef: RefObject<HTMLTextAreaElement | null>,
	value: string,
	maxHeight: number | null = DEFAULT_MAX_HEIGHT,
	singleLineThreshold = DEFAULT_SINGLE_LINE_THRESHOLD,
): boolean {
	const [isMultiline, setIsMultiline] = useState(false);

	useLayoutEffect(() => {
		const element = textareaRef.current;
		if (!element) {
			return;
		}

		if (!value) {
			element.style.height = "";
			element.style.overflowY = "hidden";
			setIsMultiline(false);
			return;
		}

		element.style.height = "auto";
		const scrollHeight = element.scrollHeight;
		if (maxHeight === null) {
			element.style.height = `${scrollHeight}px`;
			element.style.overflowY = "hidden";
		} else {
			element.style.height = `${Math.min(scrollHeight, maxHeight)}px`;
			element.style.overflowY = scrollHeight > maxHeight ? "auto" : "hidden";
		}

		const hasExplicitNewline = value.includes("\n");
		if (hasExplicitNewline || scrollHeight > singleLineThreshold) {
			setIsMultiline(true);
		} else if (value.length < MULTILINE_HYSTERESIS_LENGTH) {
			setIsMultiline(false);
		}
	}, [maxHeight, singleLineThreshold, textareaRef, value]);

	return isMultiline;
}
