import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CbcBlockInfo } from "../model/packet-model";

export interface CbcBlocksViewProps {
	blocks: CbcBlockInfo[];
}

function summarizeVisibleBlocks(
	blocks: CbcBlockInfo[],
): Array<
	| { kind: "block"; block: CbcBlockInfo }
	| { kind: "ellipsis"; hiddenCount: number }
> {
	if (blocks.length <= 4) {
		return blocks.map((block) => ({ kind: "block" as const, block }));
	}
	const first = blocks[0];
	const second = blocks[1];
	const last = blocks[blocks.length - 1];
	if (!first || !second || !last) {
		return [];
	}
	return [
		{ kind: "block", block: first },
		{ kind: "block", block: second },
		{ kind: "ellipsis", hiddenCount: blocks.length - 3 },
		{ kind: "block", block: last },
	];
}

export function CbcBlocksView({ blocks }: CbcBlocksViewProps) {
	const visibleBlocks = summarizeVisibleBlocks(blocks);
	if (visibleBlocks.length === 0) {
		return null;
	}

	return (
		<section className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[13px] font-semibold text-foreground">
					AES-128-CBC Blok Zinciri
				</span>
				<span className="text-[13px] text-muted-foreground tabular-nums">
					{blocks.length} blok
				</span>
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				<div className="rounded-lg border border-primary/35 bg-primary/10 px-2 py-1.5 text-[13px] font-medium text-foreground">
					IV (16 B)
				</div>

				{visibleBlocks.map((item) => {
					if (item.kind === "ellipsis") {
						return (
							<div
								key="ellipsis"
								className="flex items-center gap-1.5 text-[13px] text-muted-foreground"
							>
								<ArrowRight className="h-3.5 w-3.5 shrink-0" />
								<span className="rounded-lg border border-dashed border-border px-2 py-1">
									+{item.hiddenCount} blok
								</span>
							</div>
						);
					}

					const block = item.block;
					return (
						<div
							key={block.index}
							className="flex items-center gap-1.5 text-[13px]"
						>
							<ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
							<div
								className={cn(
									"rounded-lg border px-2 py-1.5",
									block.paddingBytes > 0
										? "border-success/35 bg-success/10"
										: "border-border bg-surface-1/90",
								)}
							>
								<div className="font-medium text-foreground tabular-nums">
									Blok #{block.index + 1}
								</div>
								<div className="text-[13px] text-muted-foreground tabular-nums">
									{block.isExtraPaddingBlock
										? `16 B ek dolgu (${block.paddingHexByte})`
										: block.paddingBytes > 0
											? `${block.dataBytes} B + ${block.paddingBytes} B (${block.paddingHexByte})`
											: "16 B veri"}
								</div>
							</div>
						</div>
					);
				})}
			</div>
		</section>
	);
}
