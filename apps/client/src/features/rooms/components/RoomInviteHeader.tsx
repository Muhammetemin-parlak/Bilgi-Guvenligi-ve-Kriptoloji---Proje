import type { RoomPreviewSummary } from "@kripto/protocol";
import { Lock, Users } from "lucide-react";
import { SecurityModeBadge } from "@/components/SecurityModeBadge";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import { BANNER_GRADIENTS, getDefaultBanner } from "../lib/room-presets";
import { RoomVisibilityBadge } from "./RoomVisibilityBadge";

export interface RoomInviteHeaderProps {
	headingId: string;
	roomInfo?: RoomPreviewSummary;
}

export function RoomInviteHeader({
	headingId,
	roomInfo,
}: RoomInviteHeaderProps) {
	const bannerPreset = roomInfo
		? (roomInfo.banner ?? getDefaultBanner(roomInfo.mode))
		: "amber";

	return (
		<header className="border-b border-border/70">
			<div className="relative h-40 w-full overflow-hidden sm:h-44">
				{roomInfo?.bannerImageUrl ? (
					<>
						<img
							src={resolveRelayAssetUrl(roomInfo.bannerImageUrl)}
							alt=""
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 h-full w-full object-cover"
						/>
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 bg-linear-to-b from-black/10 via-transparent to-surface-1"
						/>
					</>
				) : (
					<>
						<div
							aria-hidden="true"
							className={cn(
								"pointer-events-none absolute inset-0 bg-linear-to-br",
								BANNER_GRADIENTS[bannerPreset],
							)}
						/>
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent via-transparent to-surface-1"
						/>
					</>
				)}
			</div>

			<div className="relative z-10 -mt-4 px-6 pb-5">
				<div className="flex flex-wrap items-center gap-1.5">
					{roomInfo ? (
						<>
							<SecurityModeBadge mode={roomInfo.mode} size="md" />
							<RoomVisibilityBadge visibility={roomInfo.visibility} size="md" />
							<Badge
								size="md"
								tone="neutral"
								icon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
							>
								{roomInfo.memberCount} üye
							</Badge>
						</>
					) : (
						<>
							<RoomVisibilityBadge visibility="private" size="md" />
							<Badge
								size="md"
								tone="warning"
								icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
							>
								6 haneli kod gerekli
							</Badge>
						</>
					)}
				</div>

				<div className="mt-3">
					<p className="text-[13px] font-medium text-muted-foreground">
						{roomInfo ? "Bir odaya davet edildin" : "Özel odaya davet edildin"}
					</p>
					<h1
						id={headingId}
						className="mt-0.5 text-xl font-semibold tracking-tight text-foreground wrap-anywhere sm:text-2xl"
					>
						{roomInfo ? roomInfo.name : "Özel Oda Daveti"}
					</h1>
					<p className="mt-1 text-sm leading-relaxed text-muted-foreground wrap-anywhere">
						{roomInfo
							? (roomInfo.description ??
								"Görüşmeye katılmak için kimlik ve şifreleme tercihlerini seç.")
							: "Oda bilgilerini görmek ve katılmak için 6 haneli katılım kodunu girin."}
					</p>
				</div>
			</div>
		</header>
	);
}
