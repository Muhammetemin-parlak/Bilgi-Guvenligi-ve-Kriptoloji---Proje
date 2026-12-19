import {
	Clock,
	Crown,
	FileText,
	PanelLeft,
	Radar,
	Search,
	UserPlus,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Avatar, Badge, type Segment, SegmentedControl } from "@/components/ui";
import { cn } from "@/lib/utils";
import kuytuIconDark from "@/public/kuytu-icon-dark.svg";
import eggAvatar from "@/public/landing/egg-targaryen-profile-picture.webp";
import jimmyAvatar from "@/public/landing/jimmy-profile-picture.webp";
import manInBlackAvatar from "@/public/landing/man-in-the-black-profile-picture.webp";

type ShowcaseInspectorTab = "stream" | "session";

interface ShowcaseMessage {
	id: string;
	author: string;
	time: string;
	text: string;
	envelopeType: "message.send" | "file.chunk";
	iv: string;
	wirePayload: string;
	attachment?: {
		name: string;
		meta: string;
	};
}

const MEMBERS: ReadonlyArray<{
	name: string;
	avatar: string;
	isFounder?: boolean;
}> = [
	{ name: "1KediBeni7", avatar: eggAvatar, isFounder: true },
	{ name: "SifreliTost", avatar: jimmyAvatar },
	{ name: "ManInTheBlack", avatar: manInBlackAvatar },
];

const MEMBER_AVATARS: Record<string, string> = Object.fromEntries(
	MEMBERS.map((member) => [member.name, member.avatar]),
);

const MESSAGES: ReadonlyArray<ShowcaseMessage> = [
	{
		id: "m1",
		author: "SifreliTost",
		time: "14:22",
		text: "gta 6 erken erişimi şifreli attım rockstar ağı dinliyorsa boşuna uğraşmasın",
		envelopeType: "file.chunk",
		iv: "fK9mR2xQp4vL8nT1wZ6yHg==",
		wirePayload: "9xQ2mV7kP4nB8wR1tL5zC0aJ3hF6yD==",
		attachment: {
			name: "gta6_full_indir_virussuz_gercek.exe",
			meta: "42 MB · SHA-256 doğrulandı",
		},
	},
	{
		id: "m2",
		author: "1KediBeni7",
		time: "14:23",
		text: "wiresharktan bakan varsa gta yerine sağdaki gibi harf çorbası görecek",
		envelopeType: "message.send",
		iv: "ABEiM0RVZneImaq7zN3u/w==",
		wirePayload: "BZQynldb1Oher10o3hB2ew8kQ9tV4x==",
	},
	{
		id: "m3",
		author: "ManInTheBlack",
		time: "14:24",
		text: "claude CADO-NFS'i GPU'ya portla RSA'yı kır hiç hata yapma",
		envelopeType: "message.send",
		iv: "mN4vC8xZ2kP7rT5wQ1bY9g==",
		wirePayload: "rT8nM3vK6wP2zL9qX4cB7hJ1yF5dSa==",
	},
];

const INSPECTOR_TABS: Segment[] = [
	{ value: "stream", label: "Akış" },
	{ value: "session", label: "Oturum" },
];

export function HeroWorkspacePreview() {
	const reduced = useReducedMotion();
	const [selectedId, setSelectedId] = useState<string>("m2");
	const [inspectorTab, setInspectorTab] =
		useState<ShowcaseInspectorTab>("stream");

	const activeMessage =
		MESSAGES.find((item) => item.id === selectedId) ?? MESSAGES[0];

	return (
		<div className="relative isolate mx-auto mt-10 w-full">
			{/* Ambient rim glow strictly behind the bezel */}
			<motion.div
				aria-hidden="true"
				className="pointer-events-none absolute -top-8 inset-x-[14%] -z-10 h-32 rounded-full bg-primary/22 blur-3xl"
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={
					reduced
						? { duration: 0.2 }
						: { duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.1 }
				}
			/>

			{/* Fixed-height clipped stage prevents any layout shift or overlap while the bezel rises and tilts in */}
			<div
				className="h-[362px] overflow-hidden sm:h-[418px] [mask-image:linear-gradient(to_bottom,#000_52%,rgba(0,0,0,0.75)_72%,transparent_100%)]"
				style={{ perspective: "2200px", perspectiveOrigin: "50% 0%" }}
			>
				<motion.section
					className="relative rounded-t-[26px] border border-b-0 border-foreground/15 bg-linear-to-b from-primary/[0.14] via-foreground/[0.045] to-foreground/[0.015] p-2.5 pb-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-md sm:p-3 sm:pb-0"
					initial={
						reduced
							? { opacity: 0 }
							: { opacity: 0, y: 36, rotateX: 14, scale: 0.96 }
					}
					animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
					transition={
						reduced
							? { duration: 0.25 }
							: { duration: 1.05, ease: [0.16, 1, 0.3, 1], delay: 0.08 }
					}
					style={{ transformOrigin: "50% 0%" }}
					aria-label="Kuytu uygulama önizlemesi"
				>
					{/* Outer bezel specular edge light */}
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-x-[8%] top-0 z-20 h-px bg-linear-to-r from-transparent via-foreground/40 to-transparent"
					/>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-x-[22%] top-0 z-20 h-px bg-linear-to-r from-transparent via-primary/80 to-transparent"
					/>

					{/* Inner app window recessed inside the glass bezel */}
					<div className="relative overflow-hidden rounded-t-2xl border border-b-0 border-foreground/12 bg-surface-1/95 text-left">
						{/* Inner window hairline catch */}
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-x-[12%] top-0 z-20 h-px bg-linear-to-r from-transparent via-foreground/20 to-transparent"
						/>

						{/* Quiet window chrome */}
						<div
							aria-hidden="true"
							className="relative flex h-10 items-center justify-center border-b border-border/60 bg-surface-2/60 px-4"
						>
							<div className="absolute left-4 flex items-center gap-1.5">
								<span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
								<span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
								<span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
							</div>
							<div className="inline-flex items-center gap-1.5 rounded-md border border-border/60 bg-surface-1/80 px-2.5 py-0.5 text-[13px] text-muted-foreground">
								<img
									src={kuytuIconDark}
									alt=""
									aria-hidden="true"
									className="block size-4 shrink-0"
								/>
								<span>kuytu / proje-ekibi</span>
							</div>
						</div>

						{/* 3-pane workspace showcase */}
						<div className="grid min-h-[420px] grid-cols-1 md:grid-cols-[232px_minmax(0,1fr)] lg:grid-cols-[236px_minmax(0,1fr)_280px]">
							{/* Left sidebar peek */}
							<aside
								aria-hidden="true"
								className="hidden flex-col border-r border-border/60 bg-surface-1 md:flex"
							>
								<div className="flex h-20 flex-col justify-between border-b border-border/60 bg-linear-to-br from-primary/28 via-primary/8 to-surface-2 p-3.5">
									<div className="flex items-center justify-between gap-2">
										<span className="truncate text-base font-semibold text-foreground">
											Proje Ekibi
										</span>
										<span className="flex size-7 items-center justify-center rounded-lg bg-surface-1/50 text-foreground/80">
											<UserPlus className="h-3.5 w-3.5" />
										</span>
									</div>
									<span className="text-[13px] text-muted-foreground">
										Güvenli · Özel oda
									</span>
								</div>

								<div className="px-3.5 py-3.5">
									<div className="flex items-center gap-2">
										<span className="text-[13px] font-medium text-muted-foreground">
											Çevrimiçi
										</span>
										<Badge size="sm" tone="neutral">
											{MEMBERS.length}
										</Badge>
									</div>
									<ul className="mt-2.5 space-y-1.5">
										{MEMBERS.map((member) => (
											<li
												key={member.name}
												className="flex items-center gap-2.5 px-1 py-1"
											>
												<Avatar
													name={member.name}
													src={member.avatar}
													size="sm"
												/>
												<div className="flex min-w-0 flex-1 items-center gap-1.5">
													<span className="truncate text-sm font-medium text-foreground">
														{member.name}
													</span>
													{member.isFounder ? (
														<Crown className="h-3.5 w-3.5 shrink-0 text-warning" />
													) : null}
												</div>
											</li>
										))}
									</ul>
								</div>
							</aside>

							{/* Center chat timeline */}
							<div className="flex min-w-0 flex-col bg-surface-1">
								<div
									aria-hidden="true"
									className="grid h-13 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-border/60 px-4"
								>
									<span className="flex size-8 items-center justify-center justify-self-start rounded-lg bg-surface-2 text-foreground/85">
										<PanelLeft className="h-4 w-4" />
									</span>
									<span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums">
										<Clock className="h-3.5 w-3.5" />
										<span>29:42</span>
									</span>
									<div className="flex items-center gap-1.5 justify-self-end">
										<span className="flex size-8 items-center justify-center rounded-lg text-muted-foreground">
											<Search className="h-4 w-4" />
										</span>
										<span className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-primary">
											<Radar className="h-4 w-4" />
										</span>
									</div>
								</div>

								<div className="space-y-1 px-3 py-3.5">
									{MESSAGES.map((message) => {
										const isSelected = activeMessage.id === message.id;
										return (
											<button
												key={message.id}
												type="button"
												onClick={() => {
													setSelectedId(message.id);
													setInspectorTab("stream");
												}}
												aria-pressed={isSelected}
												className={cn(
													"flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-3/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
													isSelected && "bg-primary/10 ring-1 ring-primary/30",
												)}
											>
												<Avatar
													name={message.author}
													src={MEMBER_AVATARS[message.author]}
													size="sm"
												/>
												<div className="min-w-0 flex-1">
													<div className="flex items-baseline gap-2">
														<span className="text-sm font-semibold text-foreground">
															{message.author}
														</span>
														<span className="text-[13px] text-muted-foreground tabular-nums">
															{message.time}
														</span>
													</div>
													<p className="mt-0.5 text-sm leading-relaxed text-foreground/90">
														{message.text}
													</p>
													{message.attachment ? (
														<div className="mt-2 inline-flex max-w-full items-center gap-2.5 rounded-xl border border-border/70 bg-surface-2/75 px-3 py-2">
															<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
																<FileText className="h-4 w-4" />
															</span>
															<div className="min-w-0 leading-tight">
																<p className="truncate text-sm font-medium text-foreground">
																	{message.attachment.name}
																</p>
																<p className="truncate text-[13px] text-muted-foreground">
																	{message.attachment.meta}
																</p>
															</div>
														</div>
													) : null}
												</div>
											</button>
										);
									})}
								</div>
							</div>

							{/* Right Inspector panel (open by default on desktop) */}
							<aside className="hidden flex-col border-l border-border/60 bg-surface-1 lg:flex">
								<div className="flex h-13 shrink-0 items-center gap-2 border-b border-border/60 px-4">
									<Radar className="h-4 w-4 shrink-0 text-primary" />
									<h3 className="truncate text-sm font-semibold text-foreground">
										İnceleyici
									</h3>
								</div>

								<div className="px-3.5 pt-3 pb-1.5">
									<SegmentedControl
										fullWidth
										label="İnceleyici sekmeleri"
										options={INSPECTOR_TABS}
										value={inspectorTab}
										onValueChange={(next) =>
											setInspectorTab(next === "session" ? "session" : "stream")
										}
									/>
								</div>

								{inspectorTab === "stream" ? (
									<dl className="space-y-2.5 px-3.5 py-2 text-[13px]">
										<div className="rounded-xl border border-border/60 bg-surface-2/45 p-3">
											<dt className="text-muted-foreground">Çerçeve</dt>
											<dd className="mt-1 flex items-center justify-between gap-2 text-sm font-medium text-foreground">
												<span>{activeMessage.envelopeType}</span>
												<Badge size="sm" tone="success">
													AES-128
												</Badge>
											</dd>
										</div>

										<div className="rounded-xl border border-border/60 bg-surface-2/45 p-3">
											<dt className="text-muted-foreground">
												Başlangıç Vektörü (IV)
											</dt>
											<dd className="mt-1 break-all text-[13px] text-foreground/90">
												{activeMessage.iv}
											</dd>
										</div>

										<div className="rounded-xl border border-border/60 bg-surface-2/45 p-3">
											<dt className="text-muted-foreground">Ağdaki Yük</dt>
											<dd className="mt-1 break-all text-[13px] text-foreground/90">
												{activeMessage.wirePayload}
											</dd>
										</div>
									</dl>
								) : (
									<dl className="space-y-2.5 px-3.5 py-2 text-[13px]">
										<div className="rounded-xl border border-border/60 bg-surface-2/45 p-3">
											<dt className="text-muted-foreground">
												Anahtar Değişimi
											</dt>
											<dd className="mt-1 text-sm font-medium text-foreground">
												ECDH · NIST P-256
											</dd>
										</div>
										<div className="rounded-xl border border-border/60 bg-surface-2/45 p-3">
											<dt className="text-muted-foreground">Anahtar Türetme</dt>
											<dd className="mt-1 text-sm font-medium text-foreground">
												HKDF-SHA256 (128-bit)
											</dd>
										</div>
										<div className="rounded-xl border border-border/60 bg-surface-2/45 p-3">
											<dt className="text-muted-foreground">Simetrik Motor</dt>
											<dd className="mt-1 text-sm font-medium text-foreground">
												Manuel AES-128-CBC
											</dd>
										</div>
									</dl>
								)}
							</aside>
						</div>
					</div>
				</motion.section>
			</div>
		</div>
	);
}
