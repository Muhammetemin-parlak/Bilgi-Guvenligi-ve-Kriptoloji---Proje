import { useNavigate } from "@tanstack/react-router";
import {
	ArrowRight,
	Check,
	ShieldAlert,
	ShieldCheck,
	Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { SecurityModeBadge } from "@/components/SecurityModeBadge";
import { Badge, Button, Card, CopyButton } from "@/components/ui";
import { ROOM_SECURITY_POLICY_LABELS } from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";
import type { RoomSummary } from "@/types/domain";
import { RoomVisibilityBadge } from "./RoomVisibilityBadge";

type JoinResult = { ok: true } | { ok: false; error: string };

const FALLBACK_DESCRIPTION = "Bu oda için henüz açıklama eklenmedi.";

export interface RoomCardProps {
	room: RoomSummary;
	isJoined: boolean;
	onJoin: (roomId: string) => JoinResult | Promise<JoinResult>;
}

/** A lobby room card: clicking the card opens a quick look, the footer action enters the room. */
export function RoomCard({ room, isJoined, onJoin }: RoomCardProps) {
	const navigate = useNavigate();
	const [joinError, setJoinError] = useState<string | null>(null);
	const [isJoining, setIsJoining] = useState(false);
	const isPrivate = room.visibility === "private";
	const isSecure = room.mode === "SECURE";
	const modeLabel = ROOM_SECURITY_POLICY_LABELS[room.mode];
	const statusText = isPrivate ? `${modeLabel} · Özel oda` : modeLabel;

	async function enterRoom() {
		if (isJoining) {
			return;
		}
		setIsJoining(true);
		setJoinError(null);
		try {
			const result = await onJoin(room.id);
			if (!result.ok) {
				setJoinError(result.error);
				return;
			}
			await navigate({ to: "/rooms/$roomId", params: { roomId: room.id } });
		} finally {
			setIsJoining(false);
		}
	}

	return (
		<Card
			title={room.name}
			avatar={
				<span
					className={cn(
						"flex h-full w-full items-center justify-center rounded-full",
						isSecure
							? "bg-success/15 text-success"
							: "bg-warning/15 text-warning",
					)}
					title={statusText}
				>
					{isSecure ? (
						<ShieldCheck className="h-4 w-4" aria-hidden="true" />
					) : (
						<ShieldAlert className="h-4 w-4" aria-hidden="true" />
					)}
				</span>
			}
			meta={
				<span className="inline-flex items-center gap-1.5 tabular-nums">
					<Users
						className="h-3.5 w-3.5 text-muted-foreground"
						aria-hidden="true"
					/>
					<span>{room.memberCount} üye</span>
				</span>
			}
			status={isPrivate ? "Özel oda" : undefined}
			details={
				<div className="space-y-3">
					<p className="min-w-0 max-w-full text-sm leading-relaxed wrap-anywhere text-muted-foreground">
						{room.description ?? FALLBACK_DESCRIPTION}
					</p>
					<dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
						<QuickLookStat
							label="Güvenlik"
							value={<SecurityModeBadge mode={room.mode} />}
						/>
						<QuickLookStat
							label="Görünürlük"
							value={<RoomVisibilityBadge visibility={room.visibility} />}
						/>
						<QuickLookStat
							label="Durum"
							value={
								<Badge
									tone={isJoined ? "info" : "neutral"}
									icon={
										isJoined ? <Check className="h-3.5 w-3.5" /> : undefined
									}
								>
									{isJoined ? "Katıldın" : "Katılmadın"}
								</Badge>
							}
						/>
					</dl>

					{isPrivate && room.joinCode ? (
						<div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 p-3">
							<div className="min-w-0">
								<p className="text-sm text-muted-foreground">Katılım kodu</p>
								<p className="mt-0.5 truncate text-sm font-semibold text-foreground">
									{room.joinCode}
								</p>
							</div>
							<CopyButton
								value={room.joinCode}
								label="Katılım kodunu kopyala"
							/>
						</div>
					) : null}
				</div>
			}
			action={
				<Button
					type="button"
					variant="secondary"
					size="sm"
					disabled={isJoining}
					aria-label={
						isJoined
							? `${room.name} odasına devam et`
							: `${room.name} odasına gir`
					}
					onClick={() => void enterRoom()}
				>
					<span>
						{isJoining ? "Katılınıyor..." : isJoined ? "Devam et" : "Gir"}
					</span>
					<ArrowRight className="h-4 w-4" aria-hidden="true" />
				</Button>
			}
		>
			{joinError ? (
				<p role="alert" className="mt-3 text-sm text-destructive">
					{joinError}
				</p>
			) : null}
		</Card>
	);
}

function QuickLookStat({ label, value }: { label: string; value: ReactNode }) {
	return (
		<div className="rounded-lg border border-border bg-surface-2 p-3">
			<dt className="text-sm text-muted-foreground">{label}</dt>
			<dd className="mt-1.5 text-sm font-semibold text-foreground">{value}</dd>
		</div>
	);
}
