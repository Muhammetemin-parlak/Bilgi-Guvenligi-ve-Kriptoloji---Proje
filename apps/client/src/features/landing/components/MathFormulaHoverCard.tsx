import katex from "katex";
import "katex/dist/katex.min.css";
import { Info } from "lucide-react";
import { useMemo } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui";

export interface MathFoundationInfo {
	label: string;
	title: string;
	formulas: readonly string[];
	description: string;
}

function MathFormula({ latex }: { latex: string }) {
	const html = useMemo(
		() =>
			katex.renderToString(latex, {
				throwOnError: false,
				displayMode: true,
			}),
		[latex],
	);

	return (
		<div
			className="py-1 text-foreground [&_.katex-display]:my-0 [&_.katex]:text-sm"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX output is generated from static compile-time LaTeX literals.
			dangerouslySetInnerHTML={{ __html: html }}
		/>
	);
}

export interface MathFormulaHoverCardProps {
	info: MathFoundationInfo;
}

export function MathFormulaHoverCard({ info }: MathFormulaHoverCardProps) {
	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className="inline-flex cursor-pointer items-center gap-1 border-b border-dashed border-muted-foreground/60 pb-0.5 text-[13px] font-medium text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<span>{info.label}</span>
					<Info
						className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent
				side="top"
				align="center"
				className="w-96 max-w-[calc(100vw-2rem)] p-4 text-left"
			>
				<div className="space-y-2.5">
					<h4 className="text-sm font-semibold text-foreground">
						{info.title}
					</h4>
					<div className="space-y-1.5 rounded-lg border border-border/80 bg-surface-2/70 px-3 py-2">
						{info.formulas.map((latex) => (
							<MathFormula key={latex} latex={latex} />
						))}
					</div>
					<p className="text-[13px] leading-relaxed text-muted-foreground">
						{info.description}
					</p>
				</div>
			</PopoverContent>
		</Popover>
	);
}
