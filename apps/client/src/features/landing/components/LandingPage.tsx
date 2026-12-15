import { useNavigate } from "@tanstack/react-router";
import { FileCheck2, Shield, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { CodeBlock } from "@/components/arc/code-block/code-block";
import SideRays from "@/components/effects/SideRays";
import {
	Badge,
	Card,
	CtaSection,
	FaqSection,
	HeroSection,
	SiteFooter,
	type SiteFooterLink,
	SiteHeader,
	type SiteHeaderDestination,
	type SiteHeaderItem,
	StatsBand,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/components/ui";
import {
	FAQ_ITEMS,
	FOOTER_COLUMNS,
	KEY_EXCHANGE_CARDS,
	LANDING_STATS,
	PAGE_CONTAINER,
} from "../data/landing-content";
import { HeroWorkspacePreview } from "./HeroWorkspacePreview";

const HEADER_NAV_ITEMS: SiteHeaderItem[] = [
	{ value: "mimari", label: "Mimari", href: "#mimari" },
	{ value: "yontemler", label: "Anahtar Yöntemleri", href: "#yontemler" },
	{ value: "sss", label: "Sıkça Sorulanlar", href: "#sss" },
];

interface ModePanelProps {
	tone: "success" | "warning" | "info";
	icon: ReactNode;
	label: string;
	title: string;
	description: ReactNode;
	children: ReactNode;
}

function ModePanel({
	tone,
	icon,
	label,
	title,
	description,
	children,
}: ModePanelProps) {
	return (
		<div className="mt-4 grid min-w-0 gap-6 rounded-2xl border border-border bg-surface-1 p-5 sm:p-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:items-center md:gap-8 md:p-8">
			<div className="min-w-0 space-y-4">
				<Badge size="lg" tone={tone} icon={icon}>
					{label}
				</Badge>
				<div className="space-y-2">
					<h3 className="text-lg font-semibold leading-snug text-foreground sm:text-xl">
						{title}
					</h3>
					<p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
						{description}
					</p>
				</div>
			</div>
			<div className="min-w-0">{children}</div>
		</div>
	);
}

const FILE_TRANSFER_STEPS = [
	{
		title: "Başlat",
		event: "file.start",
		description: "Boyut, parça sayısı ve SHA-256 özeti iletilir.",
	},
	{
		title: "Parçala ve gönder",
		event: "file.chunk",
		description: "64 KB parçalar sırayla, onay alınarak aktarılır.",
	},
	{
		title: "Doğrula",
		event: "file.end",
		description: "SHA-256 özetiyle dosya bütünlüğü kontrol edilir.",
	},
	{
		title: "İndir",
		event: "file.download",
		description: "Alıcı parçaları indirir ve dosyayı birleştirir.",
	},
] as const;

function FileTransferFlow() {
	return (
		<ol aria-label="Dosya aktarım süreci" className="divide-y divide-border/70">
			{FILE_TRANSFER_STEPS.map((step, index) => (
				<li key={step.event} className="flex gap-4 py-3.5 first:pt-0 last:pb-0">
					<span
						aria-hidden="true"
						className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 text-xs font-medium text-muted-foreground"
					>
						{index + 1}
					</span>
					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
							<h4 className="text-sm font-medium text-foreground">
								{step.title}
							</h4>
							<span className="text-sm text-muted-foreground">
								{step.event}
							</span>
						</div>
						<p className="mt-1 text-sm leading-relaxed text-muted-foreground">
							{step.description}
						</p>
					</div>
				</li>
			))}
		</ol>
	);
}

export function LandingPage() {
	const navigate = useNavigate();

	function handleHeaderNavigate(destination: SiteHeaderDestination) {
		if (destination.label === "Kripto Sohbet") {
			window.scrollTo({ top: 0, behavior: "smooth" });
			void navigate({ to: "/" });
		}
	}

	function handleFooterNavigate(link: SiteFooterLink) {
		if (link.label === "Ana Sayfa" || link.label === "Kripto Sohbet") {
			window.scrollTo({ top: 0, behavior: "smooth" });
			void navigate({ to: "/" });
		} else if (
			link.label === "Odalar" ||
			link.label === "Genel Sohbet" ||
			link.label === "Özel Oda Örneği"
		) {
			void navigate({ to: "/setup" });
		}
	}

	return (
		<div className="min-h-screen bg-background text-foreground">
			<SiteHeader
				variant="centered"
				className="[&>div]:!max-w-7xl [&>div]:!px-4 sm:[&>div]:!px-6 lg:[&>div]:!px-10"
				label="Ana gezinme"
				brand={{
					name: "Kripto Sohbet",
					mark: <Shield className="h-5 w-5 text-primary" />,
				}}
				items={HEADER_NAV_ITEMS}
				secondaryAction={null}
				primaryAction={{
					label: "Uygulamaya Geç",
					onClick: () => void navigate({ to: "/setup" }),
				}}
				onNavigate={handleHeaderNavigate}
			/>

			<main className="relative z-0">
				<div className="relative -mt-16 overflow-hidden">
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0"
					>
						<SideRays
							origin="top-right"
							rayColor1="#7c6cff"
							rayColor2="#34d399"
							blend={0.55}
							intensity={1.8}
							spread={2.6}
							density={6}
							sharpness={0.45}
							falloff={1.5}
							glow={1}
							dust={0.28}
							speed={1.5}
							followMouse
							mouseInfluence={0.25}
							opacity={0.9}
						/>
					</div>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-linear-to-t from-background via-background/80 to-transparent"
					/>

					<HeroSection
						variant="centered"
						animateIn={false}
						className="relative z-10 !bg-transparent [&>div]:!max-w-7xl [&>div]:!px-4 sm:[&>div]:!px-6 lg:[&>div]:!px-10 [&>div]:!pt-32 [&>div]:!pb-0 [&_h1]:!max-w-[20ch]"
						title="Güvenli sohbet odaları, şeffaf şifreleme."
						description="Herkese açık veya 6 haneli kodlu özel odalarda anlık mesajlaşın, dosya paylaşın; AES-128-CBC şifrelemesini ve oturum trafiğini istediğiniz an canlı inceleyin."
						primaryAction={{
							label: "Odalara Katıl",
							onClick: () => void navigate({ to: "/setup" }),
						}}
						secondaryAction={{
							label: "Mimariyi İncele",
							href: "#mimari",
						}}
						media={<HeroWorkspacePreview />}
					/>
				</div>

				<section className="py-12">
					<div className={PAGE_CONTAINER}>
						<StatsBand
							className="[&>div]:!max-w-none [&>div]:!px-0 [&>div]:!py-4 [&_h2]:!text-2xl md:[&_h2]:!text-3xl"
							stats={LANDING_STATS}
							layout="divided"
							locale="tr-TR"
							title="Protokol ve Performans Özeti"
							description="Dört farklı asimetrik anahtar değişimi ve tek tip 128-bit simetrik aktarım katmanı."
						/>
					</div>
				</section>

				<section id="mimari" className={`${PAGE_CONTAINER} scroll-mt-20 py-16`}>
					<div className="mb-8 max-w-2xl space-y-2">
						<h2 className="text-2xl font-semibold text-foreground md:text-3xl">
							Çalışma Modları ve Dosya Aktarımı
						</h2>
						<p className="text-base text-muted-foreground">
							Wireshark paket analizi için Güvensiz ve Güvenli modları anında
							karşılaştırın; tüm dosya türlerini SHA-256 bütünlük kontrolüyle
							aktarın.
						</p>
					</div>

					<Tabs defaultValue="secure">
						<TabsList>
							<TabsTrigger value="secure">Güvenli Mod</TabsTrigger>
							<TabsTrigger value="insecure">Güvensiz Mod</TabsTrigger>
							<TabsTrigger value="files">Dosya Aktarımı</TabsTrigger>
						</TabsList>

						<TabsContent value="secure">
							<ModePanel
								tone="success"
								icon={<ShieldCheck className="h-4 w-4" />}
								label="AES-128-CBC"
								title="Her mesajda yeni bir IV"
								description="Rastgele 16 baytlık başlangıç vektörü, aynı metin tekrar gönderildiğinde bile farklı şifreli çıktılar üretir. İstemci tarafında Manuel AES ve Kütüphane AES motorları seçilebilir."
							>
								<CodeBlock
									filename="message.send"
									language="json"
									code={`{
  "v": 1,
  "kind": "req",
  "type": "message.send",
  "data": {
    "mode": "SECURE",
    "iv": "ABEiM0RVZneImaq7zN3u/w==",
    "payload": "BZQynldb1Oher10o3hB2ew=="
  }
}`}
								/>
							</ModePanel>
						</TabsContent>

						<TabsContent value="insecure">
							<ModePanel
								tone="warning"
								icon={<ShieldAlert className="h-4 w-4" />}
								label="Açık metin karşılaştırması"
								title="Ağ trafiğini Wireshark'ta inceleyin"
								description={
									<>
										Üye seçimli bir odada mesaj çubuğundan Şifresiz mod
										seçildiğinde içerik{" "}
										<span className="rounded bg-surface-3 px-1.5 py-0.5 font-medium text-foreground">
											iv: null
										</span>{" "}
										olarak iletilir. Şifreli ve açık metin trafiğini yan yana
										karşılaştırabilirsiniz.
									</>
								}
							>
								<CodeBlock
									filename="message.send"
									language="json"
									code={`{
  "v": 1,
  "kind": "req",
  "type": "message.send",
  "data": {
    "mode": "INSECURE",
    "iv": null,
    "payload": "Merhaba Dunya"
  }
}`}
								/>
							</ModePanel>
						</TabsContent>

						<TabsContent value="files">
							<ModePanel
								tone="info"
								icon={<FileCheck2 className="h-4 w-4" />}
								label="64 KB parçalar"
								title="Parçalı aktarım ve bütünlük doğrulaması"
								description="Dosya türünden bağımsız olarak içerik 65.536 baytlık parçalara ayrılır. Güvenli modda her parça ayrı IV ile şifrelenir; SHA-256 özeti aktarım bütünlüğünü doğrular."
							>
								<FileTransferFlow />
							</ModePanel>
						</TabsContent>
					</Tabs>
				</section>

				<section
					id="yontemler"
					className={`${PAGE_CONTAINER} scroll-mt-20 py-16`}
				>
					<div className="mb-8 max-w-2xl space-y-2">
						<h2 className="text-2xl font-semibold text-foreground md:text-3xl">
							4 Anahtar Dağıtımı Yöntemi
						</h2>
						<p className="text-base text-muted-foreground">
							Tüm yöntemler HKDF-SHA256 ile 128-bit AES oturum anahtarı üretir.
						</p>
					</div>

					<div className="grid gap-5 sm:grid-cols-2">
						{KEY_EXCHANGE_CARDS.map((card) => (
							<Card
								key={card.title}
								className="[&>div>p]:!max-w-none"
								title={card.title}
								description={card.description}
								meta={
									<span className="text-[13px] font-medium text-foreground">
										{card.packetBytes}
									</span>
								}
								status={card.meta}
							/>
						))}
					</div>
				</section>

				<div id="sss" className="scroll-mt-20">
					<FaqSection
						variant="accordion"
						title="Sıkça Sorulan Sorular"
						description="Protokol, şifreleme motoru, dosya aktarımı ve odalar hakkında temel yanıtlar."
						items={FAQ_ITEMS}
						contact={null}
					/>
				</div>

				<section className="py-12">
					<div className={PAGE_CONTAINER}>
						<CtaSection
							className="[&>div]:!max-w-none [&>div]:!px-0 [&>div]:!py-0 [&_h2]:!text-2xl md:[&_h2]:!text-4xl"
							variant="centered"
							faces={[]}
							note=""
							title="Arayüzü ve oda akışını hemen deneyin"
							description="Herkese açık veya 6 haneli kodla korunan odalara katılın, tüm dosya türlerini paylaşın ve güvenlik merkezinden algoritmaları değiştirin."
							primaryAction={{
								label: "Uygulamayı Aç",
								onClick: () => void navigate({ to: "/setup" }),
							}}
							secondaryAction={{
								label: "Özel Oda (482910)",
								onClick: () => void navigate({ to: "/setup" }),
							}}
						/>
					</div>
				</section>
			</main>

			<div className="border-t border-border bg-background">
				<div className={PAGE_CONTAINER}>
					<SiteFooter
						variant="columns"
						className="!border-t-0 !px-0"
						brand={{
							name: "Kripto Sohbet",
							mark: <Shield className="h-5 w-5 text-primary" />,
						}}
						tagline="Bilgi Güvenliği ve Kriptoloji Projesi için tasarlanmış güvenli aktarım istemcisi."
						columns={FOOTER_COLUMNS}
						legal={[]}
						socials={[]}
						newsletter={null}
						status={null}
						year={2026}
						onNavigate={handleFooterNavigate}
					/>
				</div>
			</div>
		</div>
	);
}
