import {
	ArrowDownLeft,
	ArrowUpRight,
	KeyRound,
	Pause,
	Play,
	Radar,
	ShieldAlert,
	ShieldCheck,
	Trash2,
} from "lucide-react";
import { memo } from "react";
import { Button, EmptyState, Select } from "@/components/ui";
import { formatFileSize, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type {
	InspectorPacket,
	StreamFilter,
	StreamStats,
} from "../model/packet-model";

export interface InspectorStreamTabProps {
	packets: InspectorPacket[];
	stats: StreamStats;
	activeFilter: StreamFilter;
	onFilterChange: (filter: StreamFilter) => void;
	selectedPacketId: string | null;
	onSelectPacket: (packet: InspectorPacket) => void;
	isPaused: boolean;
	bufferedCount: number;
	onTogglePause: () => void;
	liveFrameCount?: number;
	onClearLiveFrames?: () => void;
}

const STREAM_FILTER_OPTIONS = [
	{ value: "all", label: "Tüm çerçeveler" },
	{ value: "secure", label: "Yalnızca şifreli" },
	{ value: "insecure", label: "Yalnızca düz metin" },
	{ value: "handshake", label: "El sıkışma" },
];

interface InspectorPacketRowProps {
	packet: InspectorPacket;
	isSelected: boolean;
	onSelect: (packet: InspectorPacket) => void;
}

const InspectorPacketRow = memo(function InspectorPacketRow({
	packet,
	isSelected,
	onSelect,
}: InspectorPacketRowProps) {
	const isSecure = packet.mode === "SECURE";
	const isHandshake = packet.kind === "handshake";

	return (
		<li>
			<button
				type="button"
				onClick={() => onSelect(packet)}
				className={cn(
					"flex w-full min-w-0 cursor-pointer flex-col gap-1 rounded-xl border px-3 py-2 text-left transition-colors",
					isSelected
						? "border-primary/50 bg-primary/10"
						: "border-border/70 bg-surface-2/40 hover:border-border-strong hover:bg-surface-2/80",
				)}
			>
				<div className="flex min-w-0 items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-1.5">
						{isHandshake ? (
							<KeyRound className="h-3.5 w-3.5 shrink-0 text-primary" />
						) : packet.direction === "outbound" ? (
							<ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
						) : (
							<ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
						)}
						<span className="truncate text-[13px] font-semibold text-foreground">
							{packet.envelopeType}
						</span>
					</div>
					<div className="flex shrink-0 items-center gap-1.5">
						<span className="text-[13px] text-muted-foreground tabular-nums">
							{formatTime(packet.timestamp)}
						</span>
						{isSecure ? (
							<span
								title="Şifreli (AES-128-CBC)"
								className="inline-flex text-success"
							>
								<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
							</span>
						) : (
							<span
								title="Düz metin (Şifresiz)"
								className="inline-flex text-warning"
							>
								<ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
							</span>
						)}
					</div>
				</div>

				<div className="flex min-w-0 items-center justify-between gap-2 text-[13px] text-muted-foreground">
					<span className="min-w-0 truncate">
						<span className="text-foreground/80">{packet.senderName}</span>
						{" · "}
						{packet.wirePreview}
					</span>
					<span className="shrink-0 tabular-nums">
						{formatFileSize(packet.wireBytes)}
					</span>
				</div>
			</button>
		</li>
	);
});

export function InspectorStreamTab({
	packets,
	stats,
	activeFilter,
	onFilterChange,
	selectedPacketId,
	onSelectPacket,
	isPaused,
	bufferedCount,
	onTogglePause,
	liveFrameCount = 0,
	onClearLiveFrames,
}: InspectorStreamTabProps) {
	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-2/50 px-3 py-2 text-[13px]">
				<span className="font-medium text-foreground tabular-nums">
					{stats.totalCount} çerçeve
				</span>
				<span
					className={cn(
						"font-medium tabular-nums",
						stats.secureRatioPercent === 100 ? "text-success" : "text-warning",
					)}
				>
					%{stats.secureRatioPercent} şifreli
				</span>
				<span className="text-muted-foreground tabular-nums">
					{formatFileSize(stats.totalWireBytes)}
				</span>
			</div>

			<div className="flex items-end gap-1.5">
				<div className="min-w-0 flex-1">
					<Select
						label="Çerçeve filtresi"
						value={activeFilter}
						onValueChange={(next) => onFilterChange(next as StreamFilter)}
						options={STREAM_FILTER_OPTIONS}
					/>
				</div>

				<Button
					type="button"
					variant={isPaused ? "secondary" : "ghost"}
					size="sm"
					onClick={onTogglePause}
					aria-label={isPaused ? "Akışı devam ettir" : "Akışı duraklat"}
					title={
						isPaused
							? bufferedCount > 0
								? `Devam ettir (+${bufferedCount} yeni)`
								: "Devam ettir"
							: "Akışı duraklat"
					}
					className="size-10 shrink-0 p-0"
				>
					{isPaused ? (
						<Play className="h-4 w-4" />
					) : (
						<Pause className="h-4 w-4" />
					)}
				</Button>

				{liveFrameCount > 0 && onClearLiveFrames ? (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={onClearLiveFrames}
						aria-label="Canlı çerçeveleri temizle"
						title="Canlı çerçeveleri temizle"
						className="size-10 shrink-0 p-0 text-muted-foreground hover:text-destructive"
					>
						<Trash2 className="h-4 w-4" />
					</Button>
				) : null}
			</div>

			{isPaused && bufferedCount > 0 ? (
				<p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-1.5 text-[13px] text-warning">
					Akış duraklatıldı · {bufferedCount} yeni çerçeve bekliyor
				</p>
			) : null}

			{packets.length === 0 ? (
				<EmptyState
					icon={<Radar className="h-6 w-6" />}
					title="Çerçeve bulunamadı"
					description="Bu filtreye uyan paket yok. Mesaj veya dosya göndererek akışı izleyebilirsiniz."
				/>
			) : (
				<ul className="space-y-1.5">
					{packets.map((packet) => (
						<InspectorPacketRow
							key={packet.id}
							packet={packet}
							isSelected={packet.id === selectedPacketId}
							onSelect={onSelectPacket}
						/>
					))}
				</ul>
			)}
		</div>
	);
}
