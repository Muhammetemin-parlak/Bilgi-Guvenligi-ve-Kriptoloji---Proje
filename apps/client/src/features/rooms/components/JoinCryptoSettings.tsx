import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
} from "@kripto/protocol";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { Button, SegmentedControl } from "@/components/ui";
import {
	AES_ENGINE_LABELS,
	AES_ENGINE_OPTIONS,
	KEY_EXCHANGE_OPTIONS,
	KEY_EXCHANGE_SPECS,
} from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";

export interface JoinCryptoSettingsProps {
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
	onMethodChange: (method: KeyExchangeMethod) => void;
	onAesEngineChange: (engine: AesEngine) => void;
}

export function JoinCryptoSettings({
	method,
	aesEngine,
	onMethodChange,
	onAesEngineChange,
}: JoinCryptoSettingsProps) {
	const reduceMotion = useReducedMotion() ?? false;
	const [isOpen, setIsOpen] = useState(false);
	const selectedSpec = KEY_EXCHANGE_SPECS[method];

	return (
		<div className="overflow-hidden rounded-xl border border-border/80 bg-surface-2/50">
			<div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
				<div className="flex min-w-0 items-center gap-2 text-[13px]">
					<SlidersHorizontal
						className="h-4 w-4 shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>
					<span className="truncate font-medium text-foreground">
						{selectedSpec.shortLabel} · {AES_ENGINE_LABELS[aesEngine]}
					</span>
				</div>

				<Button
					type="button"
					variant="ghost"
					size="sm"
					aria-expanded={isOpen}
					onClick={() => setIsOpen((prev) => !prev)}
				>
					<span>{isOpen ? "Kapat" : "Değiştir"}</span>
					<ChevronDown
						className={cn(
							"h-4 w-4 transition-transform duration-150",
							isOpen && "rotate-180",
						)}
						aria-hidden="true"
					/>
				</Button>
			</div>

			<AnimatePresence initial={false}>
				{isOpen ? (
					<motion.div
						key="join-crypto-settings"
						initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
						animate={
							reduceMotion ? { opacity: 1 } : { height: "auto", opacity: 1 }
						}
						exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
						transition={
							reduceMotion
								? { duration: motionTokens.duration.instant }
								: {
										height: motionTokens.spring.smooth,
										opacity: { duration: motionTokens.duration.fast },
									}
						}
						className="overflow-hidden"
					>
						<div className="space-y-4 border-t border-border/70 px-3.5 py-3.5">
							<div className="space-y-2">
								<p className="text-[13px] font-medium text-foreground">
									Anahtar Değişimi
								</p>
								<SegmentedControl
									label="Anahtar Değişimi Yöntemi"
									fullWidth
									value={method}
									onValueChange={(next) => {
										const matched = KEY_EXCHANGE_METHODS.find(
											(item) => item === next,
										);
										if (matched) {
											onMethodChange(matched);
										}
									}}
									options={[...KEY_EXCHANGE_OPTIONS]}
								/>
								<p className="text-[13px] leading-relaxed text-muted-foreground">
									{selectedSpec.summary}
								</p>
							</div>

							<div className="space-y-2">
								<p className="text-[13px] font-medium text-foreground">
									AES-128-CBC Motoru
								</p>
								<SegmentedControl
									label="AES-128-CBC Motoru"
									fullWidth
									value={aesEngine}
									onValueChange={(next) => {
										const matched = AES_ENGINES.find((item) => item === next);
										if (matched) {
											onAesEngineChange(matched);
										}
									}}
									options={[...AES_ENGINE_OPTIONS]}
								/>
							</div>
						</div>
					</motion.div>
				) : null}
			</AnimatePresence>
		</div>
	);
}
