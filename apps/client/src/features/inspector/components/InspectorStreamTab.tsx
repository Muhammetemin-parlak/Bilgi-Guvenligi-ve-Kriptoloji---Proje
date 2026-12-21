import {
	ArrowDownLeft,
	ArrowUpRight,
	Check,
	KeyRound,
	Radar,
	ShieldAlert,
	ShieldCheck,
} from "lucide-react";
import { memo } from "react";
import { EmptyState, SearchField, Select } from "@/components/ui";
import { formatFileSize, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { InspectorPacket, StreamFilter } from "../model/packet-model";

export interface InspectorStreamHeaderProps {
	activeFilter: StreamFilter;
	onFilterChange: (filter: StreamFilter) => void;
	isSearchOpen: boolean;
	searchQuery: string;
	onSearchQueryChange: (query: string) => void;
	isPaused: boolean;
	bufferedCount: number;
}

export interface InspectorStreamTabProps {
	packets: InspectorPacket[];
	onSelectPacket: (packet: InspectorPacket) => void;
	scrollTop?: number;
	viewportHeight?: number;
}

const ROW_HEIGHT_PX = 60;
const VIRTUAL_OVERSCAN = 6;
const LIST_TOP_PADDING_PX = 12;

const STREAM_FILTER_OPTIONS = [
	{ value: "all", label: "Tüm çerçeveler" },
	{ value: "messages", label: "Mesajlar" },
	{ value: "files", label: "Dosya aktarımı" },
	{ value: "handshake", label: "El sıkışma" },
	{ value: "secure", label: "Yalnızca şifreli" },
	{ value: "insecure", label: "Yalnızca düz metin" },
	{ value: "errors", label: "Hatalar" },
];

function resolveRowPreview(packet: InspectorPacket): string | null {
	const trimmed = packet.wirePreview.trim();
	if (!trimmed) {
		return null;
	}
	if (
		trimmed === packet.envelopeType ||
		trimmed.startsWith(`${packet.envelopeType} · `)
	) {
		return null;
	}
	return trimmed;
}

export function InspectorStreamHeader({
	activeFilter,
	onFilterChange,
	isSearchOpen,
	searchQuery,
	onSearchQueryChange,
	isPaused,
	bufferedCount,
}: InspectorStreamHeaderProps) {
	const showPausedBanner = isPaused && bufferedCount > 0;

	return (
		<div className="shrink-0 space-y-2 border-b border-border/80 bg-surface-1 px-4 py-2.5">
			<Select
				label="Çerçeve filtresi"
				hideLabel
				value={activeFilter}
				onValueChange={(next) => onFilterChange(next as StreamFilter)}
				options={STREAM_FILTER_OPTIONS}
			/>

			{isSearchOpen ? (
				<SearchField
					label="Çerçeve ara"
					placeholder="Tür, gönderen veya seq ara..."
					value={searchQuery}
					onValueChange={onSearchQueryChange}
					autoFocus
				/>
			) : null}

			{showPausedBanner ? (
				<p className="rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1 text-[13px] text-warning">
					Duraklatıldı · {bufferedCount} yeni çerçeve bekliyor
				</p>
			) : null}
		</div>
	);
}

interface InspectorPacketRowProps {
	packet: InspectorPacket;
	isLast: boolean;
	onSelect: (packet: InspectorPacket) => void;
	offsetTop: number;
}

const InspectorPacketRow = memo(function InspectorPacketRow({
	packet,
	isLast,
	onSelect,
	offsetTop,
}: InspectorPacketRowProps) {
	const isSecure = packet.mode === "SECURE";
	const isHandshake = packet.kind === "handshake";
	const isAck = packet.envelopeType === "res.ok";
	const preview = resolveRowPreview(packet);

	return (
		<li
			style={{
				position: "absolute",
				top: 0,
				left: 0,
				right: 0,
				height: ROW_HEIGHT_PX,
				transform: `translateY(${offsetTop}px)`,
			}}
		>
			<button
				type="button"
				onClick={() => onSelect(packet)}
				className={cn(
					"flex h-full w-full min-w-0 cursor-pointer flex-col justify-center gap-0.5 px-3 text-left transition-colors hover:bg-surface-2/80",
					!isLast && "border-b border-border/60",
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
						{isAck ? (
							<span
								title="Sunucu onayı (ACK)"
								className="inline-flex text-muted-foreground"
							>
								<Check className="h-3.5 w-3.5" aria-hidden="true" />
							</span>
						) : isSecure ? (
							<span
								title="Şifreli (AES-128-GCM)"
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
						{preview ? ` · ${preview}` : null}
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
	onSelectPacket,
	scrollTop = 0,
	viewportHeight = 600,
}: InspectorStreamTabProps) {
	if (packets.length === 0) {
		return (
			<div className="px-4 py-6">
				<EmptyState
					icon={<Radar className="h-6 w-6" />}
					title="Çerçeve bulunamadı"
					description="Bu filtreye uyan paket yok. Mesaj veya dosya göndererek akışı izleyebilirsiniz."
				/>
			</div>
		);
	}

	const totalHeight = packets.length * ROW_HEIGHT_PX;
	const relativeScrollTop = Math.max(0, scrollTop - LIST_TOP_PADDING_PX);
	const startIndex = Math.max(
		0,
		Math.floor(relativeScrollTop / ROW_HEIGHT_PX) - VIRTUAL_OVERSCAN,
	);
	const endIndex = Math.min(
		packets.length,
		Math.ceil((relativeScrollTop + viewportHeight) / ROW_HEIGHT_PX) +
			VIRTUAL_OVERSCAN,
	);
	const visiblePackets = packets.slice(startIndex, endIndex);

	return (
		<div className="px-4 pt-3 pb-4">
			<ul
				className="relative overflow-hidden rounded-xl border border-border bg-surface-2/60"
				style={{ height: totalHeight }}
			>
				{visiblePackets.map((packet, i) => {
					const index = startIndex + i;
					return (
						<InspectorPacketRow
							key={packet.id}
							packet={packet}
							isLast={index === packets.length - 1}
							onSelect={onSelectPacket}
							offsetTop={index * ROW_HEIGHT_PX}
						/>
					);
				})}
			</ul>
		</div>
	);
}
