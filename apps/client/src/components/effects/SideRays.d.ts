import type { CSSProperties, ReactElement } from "react";

export type SideRaysOrigin =
	| "top-right"
	| "top-left"
	| "bottom-right"
	| "bottom-left"
	| "right"
	| "left";

export interface SideRaysProps {
	rayColor1?: string;
	rayColor2?: string;
	blend?: number;
	origin?: SideRaysOrigin;
	speed?: number;
	intensity?: number;
	spread?: number;
	density?: number;
	sharpness?: number;
	tilt?: number;
	falloff?: number;
	glow?: number;
	saturation?: number;
	dust?: number;
	followMouse?: boolean;
	mouseInfluence?: number;
	intro?: boolean;
	lightMode?: boolean;
	opacity?: number;
	maxDevicePixelRatio?: number;
	className?: string;
	style?: CSSProperties;
}

export default function SideRays(props: SideRaysProps): ReactElement;
