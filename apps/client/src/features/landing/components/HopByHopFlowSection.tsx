import { ArrowRight, KeyRound, Lock, Server, ShieldCheck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { motionTokens } from "@/components/arc/motion-tokens";
import { PAGE_CONTAINER } from "../data/landing-content";

interface HopStep {
	step: string;
	mobileActor: string;
	title: string;
	description: string;
	before: string;
	after: string;
	highlightAfter?: boolean;
	highlightBefore?: boolean;
}

const HOP_STEPS: readonly HopStep[] = [
	{
		step: "01",
		mobileActor: "İstemci A · Anahtar A",
		title: "Şifrele ve gönder",
		description:
			"Gönderici, mesajı yalnızca kendisinin ve sunucunun bildiği Anahtar A ile şifreler.",
		before: "“Merhaba Dünya”",
		after: "BZQynldb…",
		highlightBefore: true,
	},
	{
		step: "02",
		mobileActor: "Sunucu · Anahtar A → B",
		title: "Çöz ve yeniden şifrele",
		description:
			"Sunucu paketi Anahtar A ile çözer, alıcının anahtarı ve yeni bir nonce ile tekrar şifreler.",
		before: "BZQynldb…",
		after: "9xQ2mV7k…",
	},
	{
		step: "03",
		mobileActor: "İstemci B · Anahtar B",
		title: "Al ve çöz",
		description:
			"Alıcı mesajı kendi Anahtar B’si ile okur; istemciler birbirlerinin anahtarını hiç görmez.",
		before: "9xQ2mV7k…",
		after: "“Merhaba Dünya”",
		highlightAfter: true,
	},
];

export function HopByHopFlowSection() {
	const reduced = useReducedMotion() ?? false;

	return (
		<section
			id="aktarim-akisi"
			className={`${PAGE_CONTAINER} scroll-mt-20 py-20 md:py-24`}
		>
			<div className="mb-10 max-w-2xl space-y-2.5">
				<h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
					Her geçişte yeniden şifrelenen aktarım
				</h2>
				<p className="text-base leading-relaxed text-pretty text-muted-foreground">
					Her istemci sunucuyla yalnızca kendine ait bir oturum anahtarı kurar.
					Sunucu gelen mesajı göndericinin anahtarıyla çözüp alıcının
					anahtarıyla yeniden şifreler.
				</p>
			</div>

			<div className="relative overflow-hidden rounded-2xl border border-border bg-surface-1">
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-x-10 top-0 h-px bg-linear-to-r from-transparent via-foreground/15 to-transparent"
				/>

				{/* Top transit path strip on desktop */}
				<div
					aria-hidden="true"
					className="hidden items-center gap-4 border-b border-border/70 bg-surface-2/40 px-8 py-4 md:grid md:grid-cols-[auto_1fr_auto_1fr_auto]"
				>
					<div className="flex items-center gap-2 text-sm font-medium text-foreground">
						<Lock className="h-4 w-4 text-emerald-400" />
						<span>İstemci A</span>
					</div>

					<div className="flex items-center gap-2">
						<span className="h-px flex-1 bg-linear-to-r from-emerald-400/50 to-border" />
						<span className="text-[13px] text-muted-foreground">
							Anahtar A · Nonce₁
						</span>
						<span className="h-px flex-1 bg-border" />
						<ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
					</div>

					<div className="flex items-center gap-2 text-sm font-medium text-foreground">
						<Server className="h-4 w-4 text-primary" />
						<span>Sunucu</span>
					</div>

					<div className="flex items-center gap-2">
						<span className="h-px flex-1 bg-linear-to-r from-primary/50 to-border" />
						<span className="text-[13px] text-muted-foreground">
							Anahtar B · Nonce₂
						</span>
						<span className="h-px flex-1 bg-border" />
						<ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
					</div>

					<div className="flex items-center gap-2 text-sm font-medium text-foreground">
						<KeyRound className="h-4 w-4 text-emerald-400" />
						<span>İstemci B</span>
					</div>
				</div>

				{/* 3 clean divided columns */}
				<ol
					aria-label="Sunucu üzerinden aktarım adımları"
					className="grid divide-y divide-border/70 md:grid-cols-3 md:divide-x md:divide-y-0"
				>
					{HOP_STEPS.map((item, index) => (
						<motion.li
							key={item.step}
							initial={reduced ? false : { opacity: 0, y: 10 }}
							whileInView={{ opacity: 1, y: 0 }}
							viewport={{ once: true, amount: 0.25 }}
							transition={
								reduced
									? { duration: 0 }
									: {
											duration: motionTokens.duration.considered,
											ease: [...motionTokens.ease.enter],
											delay: index * motionTokens.stagger.line,
										}
							}
							className="flex flex-col justify-between gap-6 p-6 sm:p-7"
						>
							<div className="space-y-2">
								<div className="flex items-baseline justify-between gap-2">
									<h3 className="text-base font-semibold text-foreground">
										{item.title}
									</h3>
									<span className="text-[13px] font-medium text-muted-foreground tabular-nums">
										{item.step}
									</span>
								</div>
								<p className="text-[13px] font-medium text-primary md:hidden">
									{item.mobileActor}
								</p>
								<p className="text-sm leading-relaxed text-muted-foreground">
									{item.description}
								</p>
							</div>

							<div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/70 px-3.5 py-2.5 text-[13px] tabular-nums">
								<span
									className={
										item.highlightBefore
											? "font-medium text-foreground"
											: "text-muted-foreground"
									}
								>
									{item.before}
								</span>
								<ArrowRight
									aria-hidden="true"
									className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
								/>
								<span
									className={
										item.highlightAfter
											? "font-medium text-emerald-400"
											: "font-medium text-foreground/85"
									}
								>
									{item.after}
								</span>
							</div>
						</motion.li>
					))}
				</ol>

				<div className="flex flex-col gap-2 border-t border-border/70 bg-surface-2/30 px-6 py-4 text-[13px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-7">
					<span className="inline-flex items-center gap-2 text-foreground">
						<ShieldCheck
							className="h-4 w-4 shrink-0 text-emerald-400"
							aria-hidden="true"
						/>
						<span>
							El sıkışma öncesi sunucu sertifikası doğrulanır; dosya yazarlık
							imzaları sunucudan dokunulmadan alıcıya ulaşır.
						</span>
					</span>
				</div>
			</div>
		</section>
	);
}
