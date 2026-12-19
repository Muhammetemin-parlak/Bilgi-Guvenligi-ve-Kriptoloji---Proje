import kuytuWordmarkDark from "@/public/kuytu-wordmark-dark.svg";

export interface KuytuWordmarkProps {
	className?: string;
	decorative?: boolean;
}

/**
 * Renders the Kuytu wordmark directly from `@/public/kuytu-wordmark-dark.svg`
 * so edits to the source SVG always propagate live with zero stale copies.
 */
export function KuytuWordmark({
	className,
	decorative = false,
}: KuytuWordmarkProps) {
	return (
		<img
			src={kuytuWordmarkDark}
			alt={decorative ? "" : "Kuytu"}
			aria-hidden={decorative ? true : undefined}
			className={className}
		/>
	);
}
