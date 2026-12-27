import { Check, Download, FileText, Lock, ShieldCheck } from "lucide-react";
import {
	AnimatePresence,
	LayoutGroup,
	motion,
	useReducedMotion,
} from "motion/react";
import { useId, useState } from "react";
import { motionTokens } from "@/components/arc/motion-tokens";
import { Badge, type BadgeTone, Progress } from "@/components/ui";
import { cn } from "@/lib/utils";
import { PAGE_CONTAINER } from "../data/landing-content";

type TransferStepId = "prepare" | "encrypt" | "verify" | "deliver";

interface TransferStepSpec {
	id: TransferStepId;
	number: string;
	tag: string;
	title: string;
	description: string;
	badge: string;
	badgeTone: BadgeTone;
	progress: number;
	progressLabel: string;
}

const SAMPLE_FILE = {
	name: "proje_raporu.pdf",
	sizeLabel: "12,8 MB",
	chunkCount: 205,
	transferredChunks: 139,
	fingerprint: "3c81 d04f ··· 6a19",
} as const;

const TRANSFER_STEPS: readonly TransferStepSpec[] = [
	{
		id: "prepare",
		number: "1",
		tag: "Hazırlık ve imza",
		title: "Dosya özeti ve yazar imzası hazırlanır",
		description:
			"Gönderim başlamadan önce dosyanın parmak izi hesaplanır ve göndericinin cihaz anahtarıyla imzalanır.",
		badge: "Hazırlanıyor",
		badgeTone: "neutral",
		progress: 12,
		progressLabel: "Özet, yazar imzası ve dilim planı hazırlandı",
	},
	{
		id: "encrypt",
		number: "2",
		tag: "64 KB dilimler",
		title: "Parçala, şifrele ve gönder",
		description:
			"İçerik 64 KB parçalara bölünür; güvenli modda her parça yeni bir nonce ile şifrelenir.",
		badge: "Şifreleniyor",
		badgeTone: "info",
		progress: 68,
		progressLabel: "AES-128-GCM ile parça parça aktarılıyor",
	},
	{
		id: "verify",
		number: "3",
		tag: "Bütünlük ve yazar",
		title: "Bütünlük ve gönderici doğrulanır",
		description:
			"Tüm parçalar ulaştığında dosya özeti yeniden hesaplanır ve göndericinin imzası alıcı cihazında doğrudan doğrulanır.",
		badge: "Doğrulandı",
		badgeTone: "success",
		progress: 100,
		progressLabel: "Dosya bütünlüğü ve gönderici imzası doğrulandı",
	},
	{
		id: "deliver",
		number: "4",
		tag: "Teslimat",
		title: "Birleştir ve göster",
		description:
			"Alıcı parçaları çözüp birleştirir; görseller sohbette anında önizlenir, diğer dosyalar tek tıkla indirilir.",
		badge: "Hazır",
		badgeTone: "success",
		progress: 100,
		progressLabel: "Dosya birleştirildi ve indirmeye hazır",
	},
];

const CHUNK_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const ENCRYPTED_SLOT_COUNT = 8;

function ProcessStageContent({
	step,
	reduced,
}: {
	step: TransferStepSpec;
	reduced: boolean;
}) {
	if (step.id === "prepare") {
		return (
			<dl className="divide-y divide-border/60">
				<div className="flex items-center justify-between gap-4 py-3 first:pt-0">
					<dt className="text-sm text-muted-foreground">Dosya boyutu</dt>
					<dd className="text-sm font-medium text-foreground tabular-nums">
						{SAMPLE_FILE.sizeLabel}
					</dd>
				</div>
				<div className="flex items-center justify-between gap-4 py-3">
					<dt className="text-sm text-muted-foreground">Dilim planı</dt>
					<dd className="text-sm font-medium text-foreground tabular-nums">
						{SAMPLE_FILE.chunkCount} × 64 KB
					</dd>
				</div>
				<div className="flex items-center justify-between gap-4 py-3">
					<dt className="text-sm text-muted-foreground">
						Parmak izi (SHA-256)
					</dt>
					<dd className="text-sm font-medium text-foreground tabular-nums">
						{SAMPLE_FILE.fingerprint}
					</dd>
				</div>
				<div className="flex items-center justify-between gap-4 py-3 last:pb-0">
					<dt className="text-sm text-muted-foreground">Gönderici imzası</dt>
					<dd className="text-sm font-medium text-foreground">
						Cihaz anahtarıyla imzalandı
					</dd>
				</div>
			</dl>
		);
	}

	if (step.id === "encrypt") {
		return (
			<div className="space-y-4">
				<div className="flex items-baseline justify-between gap-3">
					<span className="text-sm font-medium text-foreground">
						Şifreli dilim akışı
					</span>
					<span className="text-[13px] text-muted-foreground tabular-nums">
						{SAMPLE_FILE.transferredChunks} / {SAMPLE_FILE.chunkCount} dilim
					</span>
				</div>

				<div aria-hidden="true" className="grid grid-cols-12 gap-1.5">
					{CHUNK_SLOTS.map((slot) => {
						const isDone = slot < ENCRYPTED_SLOT_COUNT;
						const isCurrent = slot === ENCRYPTED_SLOT_COUNT;
						return (
							<motion.span
								key={slot}
								initial={reduced ? false : { opacity: 0.35, scaleY: 0.7 }}
								animate={{ opacity: 1, scaleY: 1 }}
								transition={
									reduced
										? { duration: 0 }
										: {
												...motionTokens.spring.snappy,
												delay: slot * motionTokens.stagger.item,
											}
								}
								style={{ transformOrigin: "bottom" }}
								className={cn(
									"h-10 rounded-md transition-colors",
									isDone
										? "bg-primary"
										: isCurrent
											? "bg-primary/45 ring-1 ring-primary/60"
											: "bg-surface-3",
								)}
							/>
						);
					})}
				</div>

				<p className="flex items-center gap-2 text-[13px] text-muted-foreground">
					<Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
					<span>Her 64 KB dilim ayrı 12 baytlık nonce ile şifrelenir.</span>
				</p>
			</div>
		);
	}

	if (step.id === "verify") {
		return (
			<div className="space-y-3.5">
				<dl className="divide-y divide-border/60">
					<div className="flex items-center justify-between gap-4 py-3 first:pt-0">
						<dt className="text-sm text-muted-foreground">Gönderici özeti</dt>
						<dd className="text-sm font-medium text-foreground tabular-nums">
							{SAMPLE_FILE.fingerprint}
						</dd>
					</div>
					<div className="flex items-center justify-between gap-4 py-3">
						<dt className="text-sm text-muted-foreground">Alıcı özeti</dt>
						<dd className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400 tabular-nums">
							<Check className="h-4 w-4 shrink-0" />
							<span>{SAMPLE_FILE.fingerprint}</span>
						</dd>
					</div>
					<div className="flex items-center justify-between gap-4 py-3 last:pb-0">
						<dt className="text-sm text-muted-foreground">Yazar imzası</dt>
						<dd className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400">
							<Check className="h-4 w-4 shrink-0" />
							<span>Uçtan uca doğrulandı</span>
						</dd>
					</div>
				</dl>

				<p className="text-[13px] text-muted-foreground">
					Dosya özeti birebir eşleşti ve göndericinin imzası doğrudan alıcı
					tarafında doğrulandı.
				</p>
			</div>
		);
	}

	return (
		<div className="space-y-3.5">
			<div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-surface-2/60 px-4 py-3.5">
				<div className="flex min-w-0 items-center gap-3">
					<span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
						<FileText className="h-4 w-4" />
					</span>
					<div className="min-w-0">
						<p className="truncate text-sm font-semibold text-foreground">
							{SAMPLE_FILE.name}
						</p>
						<p className="text-[13px] text-muted-foreground tabular-nums">
							{SAMPLE_FILE.sizeLabel} · Bütünlük ve yazar doğrulandı
						</p>
					</div>
				</div>
				<span
					aria-hidden="true"
					className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-1 text-foreground"
				>
					<Download className="h-4 w-4" />
				</span>
			</div>

			<p className="text-[13px] text-muted-foreground">
				Parçalar tarayıcıda birleştirilir; görseller sohbette anında açılır,
				diğer dosyalar tek tıkla indirilir.
			</p>
		</div>
	);
}

export function FileTransferSection() {
	const reduced = useReducedMotion() ?? false;
	const groupId = useId();
	const [activeStepIndex, setActiveStepIndex] = useState<number>(1);
	const activeStep = TRANSFER_STEPS[activeStepIndex] ?? TRANSFER_STEPS[1];

	return (
		<section
			id="dosya-aktarimi"
			className={`${PAGE_CONTAINER} scroll-mt-20 py-20 md:py-24`}
		>
			<div className="mb-10 max-w-2xl space-y-2.5">
				<h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
					Dosya aktarım süreci
				</h2>
				<p className="text-base leading-relaxed text-pretty text-muted-foreground">
					Gönderilen dosyalar 64 KB'lık dilimlere ayrılıp şifrelenir; alıcıya
					ulaştığında hem bütünlüğü hem de göndericinin cihaz imzası uçtan uca
					doğrulanır.
				</p>
			</div>

			<div className="relative overflow-hidden rounded-2xl border border-border bg-surface-1">
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-x-10 top-0 h-px bg-linear-to-r from-transparent via-foreground/15 to-transparent"
				/>

				<div className="grid divide-y divide-border/70 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:divide-x lg:divide-y-0">
					{/* Left live process stage */}
					<div className="flex min-w-0 flex-col p-6 sm:p-8">
						<div className="flex items-center justify-between gap-3 border-b border-border/60 pb-5">
							<div className="flex min-w-0 items-center gap-3">
								<span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-surface-2 text-primary">
									<FileText className="h-4 w-4" />
								</span>
								<div className="min-w-0">
									<h3 className="truncate text-base font-semibold text-foreground">
										{SAMPLE_FILE.name}
									</h3>
									<p className="text-[13px] text-muted-foreground tabular-nums">
										{SAMPLE_FILE.sizeLabel} · {SAMPLE_FILE.chunkCount} × 64 KB
										dilim
									</p>
								</div>
							</div>

							<Badge
								size="md"
								tone={activeStep.badgeTone}
								icon={
									activeStep.badgeTone === "success" ? (
										<ShieldCheck className="h-3.5 w-3.5" />
									) : undefined
								}
							>
								{activeStep.badge}
							</Badge>
						</div>

						<div className="mt-6 flex flex-1 flex-col justify-between gap-6">
							<div className="flex min-h-44 flex-col justify-center">
								<AnimatePresence mode="wait" initial={false}>
									<motion.div
										key={activeStep.id}
										initial={
											reduced
												? { opacity: 0 }
												: { opacity: 0, y: 6, filter: "blur(2px)" }
										}
										animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
										exit={
											reduced
												? { opacity: 0 }
												: { opacity: 0, y: -4, filter: "blur(2px)" }
										}
										transition={
											reduced
												? { duration: motionTokens.duration.instant }
												: {
														duration: motionTokens.duration.standard,
														ease: [...motionTokens.ease.enter],
													}
										}
									>
										<ProcessStageContent step={activeStep} reduced={reduced} />
									</motion.div>
								</AnimatePresence>
							</div>

							<Progress
								value={activeStep.progress}
								label={activeStep.progressLabel}
								showValue
							/>
						</div>

						<div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4 text-[13px] text-muted-foreground tabular-nums">
							<span>Parça boyutu: 64 KB</span>
							<span>Üst sınır: 100 MB</span>
						</div>
					</div>

					{/* Right interactive 4-step pipeline */}
					<div className="flex min-w-0 flex-col p-6 sm:p-8">
						<div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
							<h3 className="text-base font-semibold text-foreground">
								Adım adım aktarım
							</h3>
							<span className="text-[13px] text-muted-foreground">
								Adımları seçerek inceleyin
							</span>
						</div>

						<LayoutGroup id={groupId}>
							<ol aria-label="Dosya aktarım adımları" className="space-y-1.5">
								{TRANSFER_STEPS.map((step, index) => {
									const isActive = index === activeStepIndex;
									const isCompleted = index < activeStepIndex;
									return (
										<li key={step.id}>
											<button
												type="button"
												aria-pressed={isActive}
												onClick={() => setActiveStepIndex(index)}
												className={cn(
													"relative flex w-full cursor-pointer items-start gap-3.5 rounded-xl p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
													!isActive && "hover:bg-surface-2/45",
												)}
											>
												{isActive ? (
													<motion.span
														layoutId="file-transfer-active-step"
														transition={
															reduced
																? { duration: 0 }
																: motionTokens.spring.morph
														}
														aria-hidden="true"
														className="pointer-events-none absolute inset-0 rounded-xl border border-border/80 bg-surface-2/85"
													/>
												) : null}

												<span
													aria-hidden="true"
													className={cn(
														"relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-medium tabular-nums transition-colors",
														isActive
															? "bg-primary text-primary-foreground"
															: isCompleted
																? "bg-primary/15 text-primary"
																: "border border-border bg-surface-2 text-muted-foreground",
													)}
												>
													{isCompleted ? (
														<Check className="h-3.5 w-3.5" />
													) : (
														step.number
													)}
												</span>

												<div className="relative z-10 min-w-0 flex-1">
													<div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
														<span
															className={cn(
																"text-sm font-semibold transition-colors",
																isActive
																	? "text-foreground"
																	: "text-foreground/85",
															)}
														>
															{step.title}
														</span>
														<span className="text-[13px] text-muted-foreground">
															{step.tag}
														</span>
													</div>
													<p className="mt-1 text-sm leading-relaxed text-muted-foreground">
														{step.description}
													</p>
												</div>
											</button>
										</li>
									);
								})}
							</ol>
						</LayoutGroup>
					</div>
				</div>
			</div>
		</section>
	);
}
