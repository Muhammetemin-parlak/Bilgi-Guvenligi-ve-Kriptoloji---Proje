import {
	Check,
	FileCheck2,
	KeyRound,
	Lock,
	RefreshCw,
	ShieldCheck,
	Smartphone,
} from "lucide-react";
import { PAGE_CONTAINER } from "../data/landing-content";

const IDENTITY_CHECKS = [
	{ label: "Kök sertifika", status: "Eşleşti" },
	{ label: "Sunucu kimliği", status: "Doğrulandı" },
	{ label: "El sıkışma imzası", status: "Geçerli" },
	{ label: "Cihaz anahtarı", status: "Cihazda saklı" },
] as const;

const INTEGRITY_STEPS = [
	{ icon: Lock, label: "İçerik ve üst veri mühürlenir" },
	{ icon: ShieldCheck, label: "Doğrulama etiketi kontrol edilir" },
	{ icon: Check, label: "Bozulmuş paket reddedilir" },
] as const;

const POLICY_ROWS = [
	{
		title: "Korumalı oda",
		detail: "Yalnızca şifreli gönderim",
		active: true,
	},
	{
		title: "Esnek oda",
		detail: "Şifreli veya şifresiz seçim",
		active: false,
	},
	{
		title: "Oturum anahtarı",
		detail: "Tek tıkla yenilenebilir",
		active: true,
	},
] as const;

const SEQUENCE_NODES = ["#11", "#12", "#13", "#14"] as const;

export function SecurityPropertiesSection() {
	return (
		<section
			id="guvenlik"
			className={`${PAGE_CONTAINER} scroll-mt-20 py-20 md:py-24`}
		>
			<div className="mb-10 max-w-2xl space-y-2.5">
				<h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
					Baştan sona doğrulanabilir güvenlik
				</h2>
				<p className="text-base leading-relaxed text-pretty text-muted-foreground">
					Gizlilikten bütünlüğe, sunucu kimliğinden dosya yazarlığına kadar her
					güvenlik katmanı varsayılan olarak çalışır ve canlı olarak
					doğrulanabilir.
				</p>
			</div>

			{/* Top 4 cards: 2-col wide + 2 stacked singles on the left, tall card spanning 2 rows on the right */}
			<div className="grid gap-4 lg:grid-cols-3">
				{/* Card 1: Confidentiality (spans 2 columns) */}
				<article className="flex flex-col justify-between gap-6 rounded-2xl border border-border bg-surface-1 p-6 lg:col-span-2">
					<div className="flex flex-1 items-center justify-center py-2">
						<div className="w-full max-w-md rounded-xl border border-border/80 bg-surface-2/70 p-4">
							<div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3">
								<span className="inline-flex items-center gap-2 text-[13px] font-medium text-foreground">
									<Lock
										className="h-3.5 w-3.5 text-emerald-400"
										aria-hidden="true"
									/>
									<span>Oturum şifrelemesi açık</span>
								</span>
								<span className="text-[13px] text-muted-foreground tabular-nums">
									128 bit anahtar
								</span>
							</div>

							<div className="mt-3.5 space-y-2.5 text-sm">
								<div className="flex items-center justify-between gap-3">
									<span className="text-muted-foreground">Yazdığınız</span>
									<span className="font-medium text-foreground">
										“Toplantı notlarını ekledim.”
									</span>
								</div>
								<div className="flex items-center justify-between gap-3">
									<span className="text-muted-foreground">Ağdan geçen</span>
									<span className="rounded-md bg-surface-1 px-2.5 py-0.5 text-[13px] font-medium text-primary tabular-nums">
										BZQynldb · 9xQ2mV7k · 4f8a
									</span>
								</div>
							</div>
						</div>
					</div>

					<div className="space-y-1.5">
						<h3 className="text-base font-semibold text-foreground">
							Gizlilik
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Mesaj ve dosya içerikleri oturumunuza özel anahtarla şifrelenir;
							üst veriler dışında içerikler ağda okunamaz.
						</p>
					</div>
				</article>

				{/* Card 2: Authentication (tall right column spanning 2 rows) */}
				<article className="flex flex-col justify-between gap-6 rounded-2xl border border-border bg-surface-1 p-6 lg:row-span-2">
					<div className="flex flex-1 items-center justify-center py-2">
						<div className="w-full rounded-xl border border-border/80 bg-surface-2/70 p-3.5">
							<div className="flex items-center gap-2 border-b border-border/60 px-1.5 pb-3 text-[13px] font-medium text-foreground">
								<ShieldCheck
									className="h-4 w-4 text-emerald-400"
									aria-hidden="true"
								/>
								<span>Bağlantı doğrulaması</span>
							</div>

							<ul className="mt-2.5 space-y-1">
								{IDENTITY_CHECKS.map((item, index) => (
									<li
										key={item.label}
										className={
											index === 1
												? "flex items-center justify-between gap-3 rounded-lg bg-surface-3/80 px-2.5 py-2 text-[13px]"
												: "flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-[13px]"
										}
									>
										<span className="text-foreground">{item.label}</span>
										<span className="inline-flex items-center gap-1 font-medium text-emerald-400">
											<Check className="h-3.5 w-3.5" aria-hidden="true" />
											<span>{item.status}</span>
										</span>
									</li>
								))}
							</ul>

							<div className="mt-3 flex items-center justify-between border-t border-border/60 px-1.5 pt-2.5 text-[13px] text-muted-foreground">
								<span className="inline-flex items-center gap-1.5">
									<Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Cihaza özel kimlik</span>
								</span>
								<span>Dışa aktarılamaz</span>
							</div>
						</div>
					</div>

					<div className="space-y-1.5">
						<h3 className="text-base font-semibold text-foreground">
							Kimlik doğrulama
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Sohbet başlamadan önce sunucu sertifikası ve el sıkışma imzası
							doğrulanır; her cihazın özel anahtarı yalnızca kendi tarayıcısında
							kalır.
						</p>
					</div>
				</article>

				{/* Card 3: Integrity */}
				<article className="flex flex-col justify-between gap-6 rounded-2xl border border-border bg-surface-1 p-6">
					<div className="flex flex-1 items-center justify-center py-2">
						<ol className="w-full max-w-xs space-y-2">
							{INTEGRITY_STEPS.map((step) => {
								const Icon = step.icon;
								return (
									<li
										key={step.label}
										className="flex items-center gap-2.5 rounded-xl border border-border/80 bg-surface-2/70 px-3.5 py-2.5 text-[13px] text-foreground"
									>
										<Icon
											className="h-3.5 w-3.5 shrink-0 text-primary"
											aria-hidden="true"
										/>
										<span>{step.label}</span>
									</li>
								);
							})}
						</ol>
					</div>

					<div className="space-y-1.5">
						<h3 className="text-base font-semibold text-foreground">
							Bütünlük
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Mesajlar, üst veriler ve dosya parçaları doğrulama etiketiyle
							korunur; yolda tek bir bayt bile değişirse aktarım reddedilir.
						</p>
					</div>
				</article>

				{/* Card 4: End-to-End File Authorship */}
				<article className="flex flex-col justify-between gap-6 rounded-2xl border border-border bg-surface-1 p-6">
					<div className="flex flex-1 items-center justify-center py-2">
						<div className="w-full max-w-xs rounded-xl border border-border/80 bg-surface-2/70 p-4">
							<div className="flex items-center gap-3">
								<span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-400">
									<FileCheck2 className="h-4 w-4" aria-hidden="true" />
								</span>
								<div className="min-w-0">
									<p className="truncate text-sm font-semibold text-foreground">
										proje_raporu.pdf
									</p>
									<p className="text-[13px] text-muted-foreground">
										Gönderici tarafından imzalandı
									</p>
								</div>
							</div>

							<div className="mt-3.5 flex items-center justify-between border-t border-border/60 pt-3 text-[13px]">
								<span className="text-muted-foreground">Yazar doğrulaması</span>
								<span className="inline-flex items-center gap-1 font-medium text-emerald-400">
									<Check className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Uçtan uca geçerli</span>
								</span>
							</div>
						</div>
					</div>

					<div className="space-y-1.5">
						<h3 className="text-base font-semibold text-foreground">
							Dosya yazarlığı ve inkâr edilemezlik
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Paylaşılan her dosya göndericinin cihazıyla imzalanır; alıcı,
							sunucuya güvenmeden dosyanın gerçek sahibini doğrudan doğrular.
						</p>
					</div>
				</article>
			</div>

			{/* Bottom 2 equal-width cards */}
			<div className="mt-4 grid gap-4 md:grid-cols-2">
				{/* Card 5: Room Security Policy */}
				<article className="flex flex-col justify-between gap-6 rounded-2xl border border-border bg-surface-1 p-6">
					<div className="flex flex-1 items-center justify-center py-2">
						<div className="w-full max-w-md divide-y divide-border/60 rounded-xl border border-border/80 bg-surface-2/70 px-4">
							{POLICY_ROWS.map((row) => (
								<div
									key={row.title}
									className="flex items-center justify-between gap-4 py-3"
								>
									<div className="min-w-0">
										<p className="text-sm font-medium text-foreground">
											{row.title}
										</p>
										<p className="text-[13px] text-muted-foreground">
											{row.detail}
										</p>
									</div>
									<span
										aria-hidden="true"
										className={
											row.active
												? "flex h-5 w-9 shrink-0 items-center justify-end rounded-full bg-primary p-0.5"
												: "flex h-5 w-9 shrink-0 items-center justify-start rounded-full bg-surface-3 p-0.5"
										}
									>
										<span className="size-4 rounded-full bg-background shadow-xs" />
									</span>
								</div>
							))}
						</div>
					</div>

					<div className="space-y-1.5">
						<h3 className="text-base font-semibold text-foreground">
							Odaya göre güvenlik politikası
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Korumalı odalarda tüm mesaj ve dosya içerikleri şifreli
							gönderilir; esnek odalarda şifreli ve şifresiz gönderimi aynı
							odada karşılaştırabilirsiniz.
						</p>
					</div>
				</article>

				{/* Card 6: Replay Protection & Freshness */}
				<article className="flex flex-col justify-between gap-6 rounded-2xl border border-border bg-surface-1 p-6">
					<div className="flex flex-1 items-center justify-center py-2">
						<div className="w-full max-w-md rounded-xl border border-border/80 bg-surface-2/70 p-4">
							<div className="flex items-center justify-between gap-3">
								<div>
									<p className="text-[13px] text-muted-foreground">
										Aktif paket sırası
									</p>
									<p className="mt-0.5 text-sm font-semibold text-foreground">
										Her pakette taze tek kullanımlık değer
									</p>
								</div>
								<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
									<RefreshCw className="h-4 w-4" aria-hidden="true" />
								</span>
							</div>

							<div className="mt-5">
								<div
									aria-hidden="true"
									className="relative flex items-center justify-between"
								>
									<span className="absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 bg-primary/40" />
									{SEQUENCE_NODES.map((node, index) => {
										const isCurrent = index === SEQUENCE_NODES.length - 1;
										return (
											<span
												key={node}
												className={
													isCurrent
														? "relative z-10 flex size-4 items-center justify-center rounded-full border-2 border-primary bg-surface-2"
														: "relative z-10 size-2.5 rounded-full bg-primary"
												}
											/>
										);
									})}
								</div>
								<div className="mt-2.5 flex items-center justify-between text-[13px] text-muted-foreground tabular-nums">
									<span>Sıra #11</span>
									<span className="inline-flex items-center gap-1.5 font-medium text-foreground">
										<KeyRound
											className="h-3.5 w-3.5 text-primary"
											aria-hidden="true"
										/>
										<span>Sıra #14 · Geçerli</span>
									</span>
								</div>
							</div>
						</div>
					</div>

					<div className="space-y-1.5">
						<h3 className="text-base font-semibold text-foreground">
							Tekrar saldırısı koruması
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Her paket artan sıra numarası ve yeni bir rastgele değerle
							gönderilir; ağdan kopyalanan eski paketler tekrar kabul edilmez.
						</p>
					</div>
				</article>
			</div>
		</section>
	);
}
