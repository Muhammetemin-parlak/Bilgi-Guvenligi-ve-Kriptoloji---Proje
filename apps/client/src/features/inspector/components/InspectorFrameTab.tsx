import {
	ArrowDownLeft,
	ArrowUpRight,
	ChevronRight,
	Crosshair,
	FileCode2,
	KeyRound,
	ShieldAlert,
	ShieldCheck,
} from "lucide-react";
import { useMemo } from "react";
import {
	Badge,
	CodeBlock,
	CopyButton,
	EmptyState,
	type Segment,
	SegmentedControl,
} from "@/components/ui";
import { formatFileSize, formatTime } from "@/lib/formatters";
import type { InspectorPacket } from "../model/packet-model";
import { GcmFrameView } from "./GcmFrameView";

export type FrameViewMode = "summary" | "json";

export interface InspectorFrameHeaderProps {
	packet: InspectorPacket;
	viewMode: FrameViewMode;
	onViewModeChange: (mode: FrameViewMode) => void;
	onJumpToEntry: (entryId: string) => void;
}

export interface InspectorFrameTabProps {
	packet: InspectorPacket | null;
	viewMode: FrameViewMode;
}

const VIEW_MODE_OPTIONS: Segment[] = [
	{ value: "summary", label: "Özet" },
	{ value: "json", label: "Ham JSON" },
];

const TRANSFER_STATUS_LABELS: Record<string, string> = {
	completed: "Doğrulandı",
	transferring: "Aktarılıyor",
	pending: "Beklemede",
	failed: "Başarısız",
};

const JSON_STRING_MAX_LENGTH = 160;

/** Shortens very large string fields (e.g. 64 KB base64 chunks) for display only. */
function formatDisplayEnvelopeJson(rawJson: string): string {
	if (rawJson.length <= 2048) {
		return rawJson;
	}
	try {
		const parsed: unknown = JSON.parse(rawJson);
		return JSON.stringify(
			parsed,
			(_key, value: unknown) => {
				if (
					typeof value === "string" &&
					value.length > JSON_STRING_MAX_LENGTH
				) {
					return `${value.slice(0, 48)}…${value.slice(-24)}`;
				}
				return value;
			},
			2,
		);
	} catch {
		return `${rawJson.slice(0, 1024)}…${rawJson.slice(-256)}`;
	}
}

export function InspectorFrameHeader({
	packet,
	viewMode,
	onViewModeChange,
	onJumpToEntry,
}: InspectorFrameHeaderProps) {
	const isHandshake = packet.kind === "handshake";
	const isSecure = packet.mode === "SECURE";
	const hasSummaryView = isSecure && !isHandshake;
	const activeView: FrameViewMode = hasSummaryView ? viewMode : "json";
	const directionLabel = isHandshake
		? "El Sıkışma Yanıtı"
		: packet.direction === "outbound"
			? "Giden İstek"
			: "Gelen Bildirim";

	return (
		<div className="shrink-0 space-y-2.5 border-b border-border/80 bg-surface-1 px-4 py-3">
			<div className="overflow-hidden rounded-xl border border-border bg-surface-2/60">
				<div className="space-y-1 px-3 py-2.5">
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
								{packet.senderName}
							</span>
						</div>

						{isHandshake ? (
							<Badge size="md" color="violet">
								El Sıkışma
							</Badge>
						) : (
							<Badge
								size="md"
								tone={isSecure ? "success" : "warning"}
								icon={
									isSecure ? (
										<ShieldCheck className="h-3.5 w-3.5" />
									) : (
										<ShieldAlert className="h-3.5 w-3.5" />
									)
								}
							>
								{isSecure ? "Şifreli" : "Açık Metin"}
							</Badge>
						)}
					</div>

					<p className="text-[13px] text-muted-foreground tabular-nums">
						{directionLabel} · {formatTime(packet.timestamp)} ·{" "}
						{formatFileSize(packet.wireBytes)}
					</p>
				</div>

				{packet.sourceEntryId ? (
					<button
						type="button"
						onClick={() => onJumpToEntry(packet.sourceEntryId as string)}
						className="flex w-full cursor-pointer items-center justify-between gap-2 border-t border-border/60 px-3 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-surface-2/80 hover:text-foreground"
					>
						<span className="flex items-center gap-1.5">
							<Crosshair className="h-3.5 w-3.5 shrink-0" />
							<span>
								{packet.kind === "transfer"
									? "Sohbetteki dosyaya git"
									: "Sohbetteki mesaja git"}
							</span>
						</span>
						<ChevronRight className="h-3.5 w-3.5 shrink-0" />
					</button>
				) : null}
			</div>

			{hasSummaryView ? (
				<SegmentedControl
					fullWidth
					label="Çerçeve görünümü"
					value={activeView}
					onValueChange={(next) => onViewModeChange(next as FrameViewMode)}
					options={VIEW_MODE_OPTIONS}
				/>
			) : null}
		</div>
	);
}

export function InspectorFrameTab({
	packet,
	viewMode,
}: InspectorFrameTabProps) {
	const displayEnvelopeJson = useMemo(
		() => (packet ? formatDisplayEnvelopeJson(packet.envelopeJson) : ""),
		[packet],
	);

	if (!packet) {
		return (
			<div className="px-4 py-6">
				<EmptyState
					icon={<FileCode2 className="h-5 w-5" />}
					title="İncelenecek çerçeve seçilmedi"
					description="Akış sekmesinden bir paket seçin veya sohbette bir mesajın üzerindeki incele düğmesine basın."
					label="Çerçeve seçilmedi"
				/>
			</div>
		);
	}

	const isHandshake = packet.kind === "handshake";
	const isSecure = packet.mode === "SECURE";
	const hasSummaryView = isSecure && !isHandshake;
	const activeView: FrameViewMode = hasSummaryView ? viewMode : "json";

	return (
		<div className="min-w-0 space-y-4 px-4 pt-3">
			{activeView === "summary" ? (
				packet.gcmParts ? (
					<GcmFrameView
						nonceBase64={packet.nonceBase64}
						seq={packet.seq}
						aadJson={packet.aadJson}
						ciphertextBase64={packet.ciphertextBase64}
						tagBase64={packet.tagBase64}
						gcmParts={packet.gcmParts}
					/>
				) : null
			) : (
				<CodeBlock
					code={displayEnvelopeJson}
					copyValue={packet.envelopeJson}
					filename="Çerçeve Yükü"
					language="json"
					copyButtonMode="icon"
				/>
			)}

			{packet.fileMeta ? (
				<section className="space-y-1.5 text-[13px]">
					<div className="flex items-center justify-between gap-2">
						<h3 className="font-semibold text-foreground">
							Dosya Parçaları ve Bütünlük
						</h3>
						<Badge size="md" outline>
							{TRANSFER_STATUS_LABELS[packet.fileMeta.status] ??
								packet.fileMeta.status}
						</Badge>
					</div>

					<dl className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-surface-2/60">
						<div className="flex items-center justify-between gap-2 px-3 py-2">
							<dt className="text-muted-foreground">Parça Boyutu</dt>
							<dd className="font-medium text-foreground tabular-nums">
								{formatFileSize(packet.fileMeta.chunkSize)} ·{" "}
								{packet.fileMeta.totalChunks} parça
							</dd>
						</div>
						<div className="flex items-center justify-between gap-2 px-3 py-2">
							<dt className="text-muted-foreground">Toplam Boyut</dt>
							<dd className="font-medium text-foreground tabular-nums">
								{formatFileSize(packet.fileMeta.sizeBytes)}
							</dd>
						</div>
						{packet.fileMeta.sha256 ? (
							<div className="min-w-0 px-3 py-2">
								<div className="flex items-center justify-between gap-2">
									<dt className="text-muted-foreground">SHA-256 Özeti</dt>
									<CopyButton
										value={packet.fileMeta.sha256}
										iconOnly
										variant="plain"
										label="SHA-256 özetini kopyala"
										className="h-6 w-6 shrink-0"
									/>
								</div>
								<dd className="mt-0.5 break-all text-[13px] leading-snug text-foreground">
									{packet.fileMeta.sha256}
								</dd>
							</div>
						) : null}
					</dl>
				</section>
			) : null}
		</div>
	);
}
