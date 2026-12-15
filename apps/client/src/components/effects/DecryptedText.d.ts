import type { HTMLAttributes, ReactElement } from "react";

export type DecryptedTextAnimateOn = "hover" | "click" | "view" | "inViewHover";
export type DecryptedTextEffect = "scramble" | "fade" | "flip";
export type DecryptedTextRevealDirection =
	| "start"
	| "end"
	| "center"
	| "random";

export interface DecryptedTextProps extends HTMLAttributes<HTMLSpanElement> {
	text: string;
	speed?: number;
	maxIterations?: number;
	sequential?: boolean;
	revealDirection?: DecryptedTextRevealDirection;
	useOriginalCharsOnly?: boolean;
	characters?: string;
	parentClassName?: string;
	encryptedClassName?: string;
	animateOn?: DecryptedTextAnimateOn;
	clickMode?: "once" | "toggle";
	effect?: DecryptedTextEffect;
	scrambleColor?: string;
	loop?: boolean;
	loopDelay?: number;
	hoverRadius?: number;
}

export default function DecryptedText(props: DecryptedTextProps): ReactElement;
