import type { KeyExchangeMethod } from "@kripto/protocol";
import { useId } from "react";
import GradientASCII from "@/components/effects/GradientASCII";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";

export interface SetupProtocolVisualProps {
	method: KeyExchangeMethod;
}

export function SetupProtocolVisual({ method }: SetupProtocolVisualProps) {
	const spec = KEY_EXCHANGE_SPECS[method];
	const headingId = useId();

	return (
		<div className="flex h-full min-h-0 items-center justify-end py-4 sm:py-6 lg:py-10">
			<section
				className="relative isolate flex h-full max-h-190 min-h-90 w-full max-w-md select-none flex-col justify-end overflow-hidden rounded-2xl border border-border/70 bg-background p-4 sm:p-6 lg:p-10"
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
					className="pointer-events-none absolute inset-x-0 bottom-0 z-1 h-56 bg-linear-to-t from-background/90 via-background/55 to-transparent"
					aria-hidden="true"
				/>

				<div className="relative z-10 max-w-lg">
					<h2
						id={headingId}
						className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
					>
						{spec.label}
					</h2>
					<p className="mt-3 max-w-md text-base leading-relaxed text-foreground/90 sm:text-lg">
						{spec.summary}
					</p>
				</div>
			</section>
		</div>
	);
}
