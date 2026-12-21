import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import SideRays from "@/components/effects/SideRays";
import { KuytuWordmark } from "@/components/shared/KuytuWordmark";
import {
	CtaSection,
	FaqSection,
	HeroSection,
	SiteFooter,
	type SiteFooterLink,
	SiteHeader,
	type SiteHeaderDestination,
	type SiteHeaderItem,
	StatsBand,
} from "@/components/ui";
import eggAvatar from "@/public/landing/egg-targaryen-profile-picture.webp";
import jimmyAvatar from "@/public/landing/jimmy-profile-picture.webp";
import manInBlackAvatar from "@/public/landing/man-in-the-black-profile-picture.webp";
import {
	FAQ_ITEMS,
	FOOTER_COLUMNS,
	LANDING_STATS,
	PAGE_CONTAINER,
} from "../data/landing-content";
import { AlgorithmComparisonSection } from "./AlgorithmComparisonSection";
import { AppFeaturesSection } from "./AppFeaturesSection";
import { FileTransferSection } from "./FileTransferSection";
import { HeroWorkspacePreview } from "./HeroWorkspacePreview";
import { HopByHopFlowSection } from "./HopByHopFlowSection";
import { ModesComparisonSection } from "./ModesComparisonSection";
import { SecurityPropertiesSection } from "./SecurityPropertiesSection";

const HEADER_NAV_ITEMS: SiteHeaderItem[] = [
	{ value: "ozellikler", label: "Özellikler", href: "#ozellikler" },
	{ value: "guvenlik", label: "Güvenlik", href: "#guvenlik" },
	{ value: "yontemler", label: "Anahtar Yöntemleri", href: "#yontemler" },
	{ value: "sss", label: "Sıkça Sorulanlar", href: "#sss" },
];

function FooterWordmark() {
	return (
		<KuytuWordmark
			decorative
			className="mx-auto block w-full max-w-4xl select-none opacity-85"
		/>
	);
}

export function LandingPage() {
	const navigate = useNavigate();

	useEffect(() => {
		const root = document.documentElement;
		root.classList.add("landing-scrollbar");
		return () => {
			root.classList.remove("landing-scrollbar");
		};
	}, []);

	function handleHeaderNavigate(destination: SiteHeaderDestination) {
		if (destination.label === "Kuytu") {
			window.scrollTo({ top: 0, behavior: "smooth" });
			void navigate({ to: "/" });
		}
	}

	function handleFooterNavigate(link: SiteFooterLink) {
		if (link.label === "Ana Sayfa" || link.label === "Kuytu") {
			window.scrollTo({ top: 0, behavior: "smooth" });
			void navigate({ to: "/" });
		} else if (link.label === "Odalar") {
			void navigate({ to: "/setup" });
		}
	}

	return (
		<div className="min-h-screen bg-background text-foreground">
			<SiteHeader
				variant="centered"
				className="[&>div:first-child]:!max-w-7xl [&>div:first-child]:!px-4 sm:[&>div:first-child]:!px-6 lg:[&>div:first-child]:!px-10"
				label="Ana gezinme"
				brand={{
					name: "Kuytu",
					hideName: true,
					mark: <KuytuWordmark decorative className="block h-7 w-auto" />,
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
						description="Herkese açık veya 6 haneli kodlu özel odalarda anlık mesajlaşın, dosya paylaşın; AES-128-GCM şifrelemesini ve oturum trafiğini istediğiniz an canlı inceleyin."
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

				<AppFeaturesSection />

				{/* Act 2: Architecture & Transfer */}
				<div className="border-t border-border/50">
					<section className="py-20 md:py-24">
						<div className={PAGE_CONTAINER}>
							<StatsBand
								className="[&>div]:!max-w-none [&>div]:!px-0 [&>div]:!py-0 [&_h2]:!text-2xl [&_h2]:!font-semibold [&_h2]:!tracking-tight md:[&_h2]:!text-3xl"
								stats={LANDING_STATS}
								layout="divided"
								locale="tr-TR"
								title="Protokol özeti"
								description="Anahtar değişimi, simetrik şifreleme, kimlik doğrulama ve dosya aktarımı için temel protokol değerleri."
							/>
						</div>
					</section>

					<SecurityPropertiesSection />
					<HopByHopFlowSection />
					<ModesComparisonSection />
					<FileTransferSection />
				</div>

				{/* Act 3: Cryptographic Benchmarks, FAQ & CTA */}
				<div className="border-t border-border/50">
					<AlgorithmComparisonSection />

					<section
						id="sss"
						className="scroll-mt-20 border-t border-border/50 py-20 md:py-24"
					>
						<div className={PAGE_CONTAINER}>
							<FaqSection
								className="[&>div]:!px-0 [&>div]:!py-0 [&_h2]:!text-2xl [&_h2]:!font-semibold [&_h2]:!tracking-tight md:[&_h2]:!text-3xl"
								variant="accordion"
								title="Sıkça sorulan sorular"
								description="Protokol, şifreleme motoru, dosya aktarımı ve odalar hakkında temel yanıtlar."
								items={FAQ_ITEMS}
								contact={null}
							/>
						</div>
					</section>

					<section className="relative overflow-hidden border-t border-border/50 py-20 md:py-24">
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-x-1/4 top-8 h-64 rounded-full bg-primary/14 blur-3xl"
						/>
						<div className={`${PAGE_CONTAINER} relative z-10`}>
							<CtaSection
								className="!bg-transparent [&>div]:!max-w-none [&>div]:!px-0 [&>div]:!py-0 [&_h2]:!text-2xl md:[&_h2]:!text-4xl"
								variant="centered"
								faces={[eggAvatar, jimmyAvatar, manInBlackAvatar]}
								note="Hesap açmadan tarayıcıda anında başlayın · 100 MB dosya desteği"
								title="İlk güvenli odanızı saniyeler içinde açın."
								description="Kayıt veya kurulum gerekmez. Rumuzunuzu seçin, ister herkese açık odalara katılın ister 6 haneli kodla kendi özel odanızı kurun."
								primaryAction={{
									label: "Uygulamayı Aç",
									onClick: () => void navigate({ to: "/setup" }),
								}}
								secondaryAction={null}
							/>
						</div>
					</section>
				</div>
			</main>

			<div className="border-t border-border/70 bg-background">
				<div className={PAGE_CONTAINER}>
					<SiteFooter
						variant="logo"
						className="!border-t-0 !px-0 !pt-16"
						brand={{
							name: "Kuytu",
							hideName: true,
							mark: <KuytuWordmark decorative className="block h-7 w-auto" />,
						}}
						tagline="Gürültüden uzak, kör güvene kapalı. Her paketi kendi gözünüzle doğrulayabildiğiniz güvenli sohbet odaları."
						columns={FOOTER_COLUMNS}
						legal={[]}
						socials={[]}
						newsletter={null}
						status={null}
						year={2026}
						watermark={<FooterWordmark />}
						onNavigate={handleFooterNavigate}
					/>
				</div>
			</div>
		</div>
	);
}
