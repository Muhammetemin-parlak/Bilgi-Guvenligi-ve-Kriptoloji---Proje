import type { KeyExchangeMethod } from "@kripto/protocol";
import { useId } from "react";
import GradientASCII from "@/components/effects/GradientASCII";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";

export interface SetupProtocolVisualProps {
	method: KeyExchangeMethod;
	compact?: boolean;
	className?: string;
}

export function SetupProtocolVisual({
	method,
	compact = false,
	className,
}: SetupProtocolVisualProps) {
	const spec = KEY_EXCHANGE_SPECS[method];
	const headingId = useId();

	const card = (
		<section
			className={cn(
				"relative isolate flex w-full select-none flex-col justify-end overflow-hidden rounded-2xl border border-border/70 bg-background",
				compact
					? "h-full min-h-48 flex-1 p-6"
					: "h-full max-h-190 min-h-90 max-w-md p-4 sm:p-6 lg:p-10",
				compact && className,
			)}
			aria-labelledby={headingId}
		>
			<div
				className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-5/6 opacity-95 mask-t-from-40%"
				aria-hidden="true"
			>
				<GradientASCII
					shape="rise"
					colors={["#875bff", "#c5b8ff", "#83efff"]}
					cellSize={18}
					density={1}
					glyphOpacity={1}
					glow={0.8}
					flicker={0.08}
					flow={0.3}
					speed={0.35}
					gradientOpacity={0.95}
					grain={0.015}
					mouseInteraction={false}
					intro
					className="h-full w-full"
				/>
			</div>

			<div
				className={cn(
					"pointer-events-none absolute inset-x-0 bottom-0 z-1 bg-linear-to-t from-background/90 via-background/55 to-transparent",
					compact ? "h-48" : "h-56",
				)}
				aria-hidden="true"
			/>

			<div className="relative z-10 max-w-lg">
				<h2
					id={headingId}
					className={cn(
						"font-semibold tracking-tight text-foreground",
						compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl",
					)}
				>
					{spec.label}
				</h2>
				<p
					className={cn(
						"max-w-md leading-relaxed text-foreground/90",
						compact ? "mt-2 text-sm sm:text-base" : "mt-3 text-base sm:text-lg",
					)}
				>
					{spec.summary}
				</p>
			</div>
		</section>
	);

	if (compact) {
		return card;
	}

	return (
		<div
			className={cn(
				"flex h-full min-h-0 items-center justify-end py-4 sm:py-6 lg:py-10",
				className,
			)}
		>
			{card}
		</div>
	);
}
