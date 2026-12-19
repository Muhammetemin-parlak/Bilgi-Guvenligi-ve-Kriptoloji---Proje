import { Lock, Radar, Search, Users } from "lucide-react";
import { AvatarGroup, type AvatarGroupMember } from "@/components/ui";
import birdConure from "@/public/landing/birds/kevin-mueller-aeNg4YA41P8-unsplash.webp";
import birdOwl from "@/public/landing/birds/sonder-quest-vTpr9AZD1QE-unsplash.webp";
import birdKingfisher from "@/public/landing/birds/vincent-van-zalinge-vUNQaTtZeOo-unsplash.webp";
import duneRoomBanner from "@/public/landing/dune-room-banner.webp";
import eggAvatar from "@/public/landing/egg-targaryen-profile-picture.webp";
import flapjackAvatar from "@/public/landing/flapjack.webp";
import jimmyAvatar from "@/public/landing/jimmy-profile-picture.webp";
import manInBlackAvatar from "@/public/landing/man-in-the-black-profile-picture.webp";
import { PAGE_CONTAINER } from "../data/landing-content";

const SAMPLE_PROFILES: AvatarGroupMember[] = [
	{ name: "Egg Targaryen", src: eggAvatar },
	{ name: "Jimmy McGill", src: jimmyAvatar },
	{ name: "Siyahlı Adam", src: manInBlackAvatar },
	{ name: "Flapjack", src: flapjackAvatar },
];

const SEARCH_TOKENS = [
	{ key: "kimden", value: "Jimmy" },
	{ key: "içerik", value: "görsel" },
] as const;

export function AppFeaturesSection() {
	return (
		<section
			id="ozellikler"
			className={`${PAGE_CONTAINER} scroll-mt-20 py-20 md:py-24`}
		>
			<div className="mb-10 max-w-2xl space-y-2.5">
				<h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
					Sohbet, medya ve oda yönetimi bir arada.
				</h2>
				<p className="text-base leading-relaxed text-pretty text-muted-foreground">
					Hesap açmadan saniyeler içinde oda kurun; görselleri kolaj halinde
					paylaşın, eski mesajları filtrelerle anında bulun ve isterseniz
					trafiği canlı izleyin.
				</p>
			</div>

			{/* Top row: 2 visual hero cards with identical visual stage height */}
			<div className="grid gap-6 md:grid-cols-2">
				{/* Card 1: Real photo collage + all file types */}
				<article className="flex flex-col rounded-2xl border border-border bg-surface-1 p-5 sm:p-6">
					<div className="grid h-64 grid-cols-[1.15fr_1fr] grid-rows-2 gap-1.5 overflow-hidden rounded-xl bg-surface-2">
						<img
							src={birdConure}
							alt="Sohbette paylaşılan papağan fotoğrafı"
							loading="lazy"
							className="row-span-2 h-full w-full object-cover object-[50%_20%]"
						/>
						<img
							src={birdKingfisher}
							alt="Sohbette paylaşılan yalıçapkını fotoğrafı"
							loading="lazy"
							className="h-full w-full object-cover object-[65%_25%]"
						/>
						<div className="relative h-full w-full overflow-hidden">
							<img
								src={birdOwl}
								alt="Sohbette paylaşılan baykuş fotoğrafı"
								loading="lazy"
								className="h-full w-full object-cover object-[50%_16%]"
							/>
							<span
								aria-hidden="true"
								className="absolute right-2 bottom-2 rounded-md border border-white/15 bg-black/65 px-2 py-0.5 text-[13px] font-semibold text-white backdrop-blur-sm tabular-nums"
							>
								+7
							</span>
						</div>
					</div>

					<div className="mt-5 space-y-1.5">
						<h3 className="text-lg font-semibold text-foreground">
							Görsel kolajları ve her türlü dosya
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Fotoğraf, PDF, ses, video ve 100 MB’a kadar tüm dosyaları
							sürükleyip bırakın; ardışık görseller otomatik kolaj olur ve tam
							ekran açılır.
						</p>
					</div>
				</article>

				{/* Card 2: Real Dune room banner + 6-digit invite code */}
				<article className="flex flex-col rounded-2xl border border-border bg-surface-1 p-5 sm:p-6">
					<div className="relative h-64 overflow-hidden rounded-xl bg-surface-2">
						<img
							src={duneRoomBanner}
							alt="Arrakis temalı özel sohbet odası kapak görseli"
							loading="lazy"
							className="h-full w-full object-cover object-center"
						/>
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/85 via-black/20 to-transparent"
						/>
						<div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
							<div className="min-w-0">
								<p className="truncate text-base font-semibold text-white">
									Dune Okuma Kulübü
								</p>
								<p className="text-[13px] text-white/80">
									Arrakis · Özel oda · 24 saat süreli
								</p>
							</div>
							<span className="shrink-0 rounded-lg border border-white/15 bg-black/55 px-3 py-1 text-[13px] font-semibold text-white backdrop-blur-md tabular-nums">
								Kod: 482 910
							</span>
						</div>
					</div>

					<div className="mt-5 space-y-1.5">
						<h3 className="text-lg font-semibold text-foreground">
							Herkese açık veya 6 haneli özel odalar
						</h3>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Odanıza özel kapak görseli seçin, 6 haneli kod veya davet
							bağlantısı paylaşın; dilerseniz süreli oda açıp üyeleri yönetin.
						</p>
					</div>
				</article>
			</div>

			{/* Bottom row: 3 quiet, breathable pillars with aligned micro-showcases */}
			<div className="mt-10 grid gap-8 border-t border-border/70 pt-8 md:grid-cols-3">
				<div className="flex flex-col justify-between gap-5">
					<div className="space-y-2.5">
						<div className="flex items-center gap-2 text-foreground">
							<Search className="h-4 w-4 shrink-0 text-primary" />
							<h3 className="text-base font-semibold">Akıllı mesaj arama</h3>
						</div>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Gönderici, tarih, ek türü veya güvenlik durumuna göre oda
							geçmişinde aradığınız mesajı saniyeler içinde bulun.
						</p>
					</div>

					<div className="flex min-h-12 flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-surface-1 px-3 py-2">
						<Search
							aria-hidden="true"
							className="h-4 w-4 shrink-0 text-muted-foreground"
						/>
						{SEARCH_TOKENS.map((token) => (
							<span
								key={token.key}
								className="rounded-md bg-surface-2 px-2 py-0.5 text-[13px] text-muted-foreground"
							>
								<span className="font-medium text-foreground">
									{token.key}:
								</span>{" "}
								{token.value}
							</span>
						))}
					</div>
				</div>

				<div className="flex flex-col justify-between gap-5">
					<div className="space-y-2.5">
						<div className="flex items-center gap-2 text-foreground">
							<Users className="h-4 w-4 shrink-0 text-primary" />
							<h3 className="text-base font-semibold">Hesapsız hızlı profil</h3>
						</div>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Kayıt formu veya parola yok. Rumuzunuzu ve profil fotoğrafınızı
							seçip çevrimiçi üye listesiyle hemen sohbete katılın.
						</p>
					</div>

					<div className="flex min-h-12 items-center [&_img]:object-top">
						<AvatarGroup
							members={SAMPLE_PROFILES}
							max={3}
							size="lg"
							label="Oda üyeleri"
						/>
					</div>
				</div>

				<div className="flex flex-col justify-between gap-5">
					<div className="space-y-2.5">
						<div className="flex items-center gap-2 text-foreground">
							<Radar className="h-4 w-4 shrink-0 text-primary" />
							<h3 className="text-base font-semibold">
								Tek tıkla canlı inceleyici
							</h3>
						</div>
						<p className="text-sm leading-relaxed text-muted-foreground">
							Sohbeti bölmeden yan panelden ağ paketlerini izleyin; güvenlik
							merkezinden oturum anahtarınızı dilediğiniz an yenileyin.
						</p>
					</div>

					<div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface-1 px-3.5 py-2">
						<span className="inline-flex items-center gap-2 text-[13px] font-medium text-foreground">
							<Lock
								aria-hidden="true"
								className="h-3.5 w-3.5 text-emerald-400"
							/>
							<span>AES-128-GCM</span>
							<span className="text-muted-foreground">
								· 12 B nonce · 16 B etiket
							</span>
						</span>
						<span className="shrink-0 text-[13px] font-medium text-primary tabular-nums">
							ECDH · 0,36 ms
						</span>
					</div>
				</div>
			</div>
		</section>
	);
}
