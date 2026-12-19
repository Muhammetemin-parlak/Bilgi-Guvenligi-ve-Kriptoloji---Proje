import {
	ArrowDownLeft,
	ArrowLeft,
	ArrowUpRight,
	ChevronLeft,
	ChevronRight,
	Crosshair,
	FileCode2,
	KeyRound,
	ShieldAlert,
	ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import {
	Badge,
	Button,
	CopyButton,
	EmptyState,
	ScrollArea,
	type Segment,
	SegmentedControl,
} from "@/components/ui";
import { AES_ENGINE_LABELS } from "@/lib/crypto-labels";
import { formatFileSize, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { InspectorPacket } from "../model/packet-model";
import { simulateGcmTamper } from "../model/packet-model";
import { GcmFrameView } from "./GcmFrameView";

export interface InspectorFrameTabProps {
	packet: InspectorPacket | null;
	packetIndex: number;
	totalCount: number;
	onBack?: () => void;
	onSelectPrevious: () => void;
	onSelectNext: () => void;
	onJumpToEntry: (entryId: string) => void;
}

type FrameViewMode = "wire" | "decrypted";

const VIEW_MODE_OPTIONS: Segment[] = [
	{ value: "wire", label: "Ağ Görünümü" },
	{ value: "decrypted", label: "Çözülmüş" },
];

const TRANSFER_STATUS_LABELS: Record<string, string> = {
	completed: "Doğrulandı",
	transferring: "Aktarılıyor",
	pending: "Beklemede",
	failed: "Başarısız",
};

export function InspectorFrameTab({
	packet,
	packetIndex,
	totalCount,
	onBack,
	onSelectPrevious,
	onSelectNext,
	onJumpToEntry,
}: InspectorFrameTabProps) {
	const [viewMode, setViewMode] = useState<FrameViewMode>("wire");
	const [tamperResult, setTamperResult] = useState<string | null>(null);

	if (!packet) {
		return (
			<EmptyState
				icon={<FileCode2 className="h-5 w-5" />}
				title="İncelenecek çerçeve seçilmedi"
				description="Akış sekmesinden bir paket seçin veya sohbette bir mesajın üzerindeki incele düğmesine basın."
				label="Çerçeve seçilmedi"
			/>
		);
	}

	const isHandshake = packet.kind === "handshake";
	const isSecure = packet.mode === "SECURE";
	const directionLabel = isHandshake
		? "El Sıkışma Yanıtı"
		: packet.direction === "outbound"
			? "Giden İstek"
			: "Gelen Bildirim";

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/60 px-2.5 py-2">
				<div className="flex items-center gap-1">
					{onBack ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={onBack}
							aria-label="Akış listesine dön"
							title="Akışa dön"
							className="h-7 gap-1 px-1.5 text-[13px] text-muted-foreground hover:text-foreground"
						>
							<ArrowLeft className="h-3.5 w-3.5" />
							<span>Akış</span>
						</Button>
					) : null}
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={packetIndex <= 0}
						onClick={onSelectPrevious}
						aria-label="Önceki çerçeve"
						title="Önceki çerçeve"
						className="h-7 w-7 px-0"
					>
						<ChevronLeft className="h-4 w-4" />
					</Button>
					<span className="px-1 text-[13px] font-medium text-foreground tabular-nums">
						{packetIndex + 1} / {totalCount}
					</span>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={packetIndex >= totalCount - 1}
						onClick={onSelectNext}
						aria-label="Sonraki çerçeve"
						title="Sonraki çerçeve"
						className="h-7 w-7 px-0"
					>
						<ChevronRight className="h-4 w-4" />
					</Button>
				</div>

				{packet.sourceEntryId ? (
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onClick={() => onJumpToEntry(packet.sourceEntryId as string)}
						className="h-7 gap-1 px-2 text-[13px]"
					>
						<Crosshair className="h-3.5 w-3.5" />
						<span>Mesaja Git</span>
					</Button>
				) : null}
			</div>

			<section className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3">
				<div className="flex items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
						{isHandshake ? (
							<KeyRound className="h-3.5 w-3.5 shrink-0 text-primary" />
						) : packet.direction === "outbound" ? (
							<ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
						) : (
							<ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
						)}
						<span className="truncate">{directionLabel}</span>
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

				<div className="text-sm font-semibold text-foreground">
					{packet.envelopeType}
				</div>
				<div className="text-[13px] text-muted-foreground">
					{packet.senderName} · {formatTime(packet.timestamp)} ·{" "}
					{formatFileSize(packet.wireBytes)}
				</div>
			</section>

			<SegmentedControl
				fullWidth
				label="Çerçeve görünümü"
				value={viewMode}
				onValueChange={(next) => setViewMode(next as FrameViewMode)}
				options={VIEW_MODE_OPTIONS}
			/>

			{viewMode === "wire" ? (
				<section
					className={cn(
						"space-y-2 rounded-xl border p-3",
						!isHandshake && !isSecure
							? "border-warning/40 bg-warning/10"
							: "border-border bg-surface-2/60",
					)}
				>
					<div className="flex items-center justify-between gap-2">
						<span className="text-[13px] font-semibold text-foreground">
							Envelope v1 Yükü
						</span>
						<CopyButton
							value={packet.envelopeJson}
							iconOnly
							variant="plain"
							label="Çerçeve JSON kopyala"
						/>
					</div>

					{!isHandshake && !isSecure ? (
						<p className="text-[13px] font-medium text-warning">
							Şifresiz iletim — ağ dinlemesinde düz metin doğrudan okunabilir.
						</p>
					) : null}

					<ScrollArea
						maxHeight={224}
						fade={10}
						label="Envelope v1 yükü"
						className="rounded-lg border border-border/80 bg-surface-1/90"
						viewportClassName="p-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-all text-foreground outline-none"
					>
						{packet.envelopeJson}
					</ScrollArea>
				</section>
			) : (
				<section className="space-y-3 rounded-xl border border-border bg-surface-2/60 p-3">
					<div className="space-y-1">
						<span className="text-[13px] font-semibold text-foreground">
							Çözülmüş İçerik
						</span>
						<p className="rounded-lg border border-border/80 bg-surface-1/90 p-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-foreground">
							{packet.plaintextPreview}
						</p>
					</div>

					<dl className="grid grid-cols-2 gap-2 text-[13px]">
						<div className="rounded-lg border border-border/80 bg-surface-1/90 p-2">
							<dt className="text-muted-foreground">Düz Metin</dt>
							<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
								{packet.plaintextBytes} B
							</dd>
						</div>
						<div className="rounded-lg border border-border/80 bg-surface-1/90 p-2">
							<dt className="text-muted-foreground">Kimlik Etiketi</dt>
							<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
								{packet.gcmParts ? `${packet.gcmParts.tagBytes} B` : "—"}
							</dd>
						</div>
						<div className="rounded-lg border border-border/80 bg-surface-1/90 p-2">
							<dt className="text-muted-foreground">Şifreli Yük</dt>
							<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
								{packet.ciphertextBytes > 0
									? `${packet.ciphertextBytes} B`
									: "—"}
							</dd>
						</div>
						<div className="rounded-lg border border-border/80 bg-surface-1/90 p-2">
							<dt className="text-muted-foreground">Ağ Çerçevesi</dt>
							<dd className="mt-0.5 font-semibold text-foreground tabular-nums">
								{packet.wireBytes} B
							</dd>
						</div>
					</dl>
				</section>
			)}

			{isSecure && packet.gcmParts ? (
				<GcmFrameView
					nonceBase64={packet.nonceBase64}
					seq={packet.seq}
					aadJson={packet.aadJson}
					ciphertextBase64={packet.ciphertextBase64}
					tagBase64={packet.tagBase64}
					gcmParts={packet.gcmParts}
				/>
			) : null}

			{packet.fileMeta ? (
				<section className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3 text-[13px]">
					<div className="flex items-center justify-between gap-2">
						<span className="font-semibold text-foreground">
							Dosya Parçaları ve Bütünlük
						</span>
						<Badge size="md" outline>
							{TRANSFER_STATUS_LABELS[packet.fileMeta.status] ??
								packet.fileMeta.status}
						</Badge>
					</div>

					<dl className="space-y-1.5">
						<div className="flex items-center justify-between gap-2">
							<dt className="text-muted-foreground">Parça Boyutu</dt>
							<dd className="font-medium text-foreground tabular-nums">
								64 KB · {packet.fileMeta.totalChunks} parça
							</dd>
						</div>
						<div className="flex items-center justify-between gap-2">
							<dt className="text-muted-foreground">Toplam Boyut</dt>
							<dd className="font-medium text-foreground tabular-nums">
								{formatFileSize(packet.fileMeta.sizeBytes)}
							</dd>
						</div>
						<div className="space-y-1 pt-1">
							<div className="flex items-center justify-between gap-2">
								<dt className="text-muted-foreground">SHA-256 Özeti</dt>
								<CopyButton
									value={packet.fileMeta.sha256}
									iconOnly
									variant="plain"
									label="SHA-256 özetini kopyala"
								/>
							</div>
							<dd className="break-all rounded-lg border border-border/80 bg-surface-1/90 px-2.5 py-1.5 text-[13px] text-foreground">
								{packet.fileMeta.sha256}
							</dd>
						</div>
					</dl>
				</section>
			) : null}

			<section className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3 text-[13px]">
				<h3 className="font-semibold text-foreground">Kriptografik Üstveri</h3>
				<dl className="space-y-1.5">
					<div className="flex items-center justify-between gap-2">
						<dt className="text-muted-foreground">Algoritma</dt>
						<dd className="font-medium text-foreground">
							{isHandshake
								? packet.method
								: isSecure
									? "AES-128-GCM + AAD"
									: "Yok (Düz metin)"}
						</dd>
					</div>

					<div className="flex items-center justify-between gap-2">
						<dt className="text-muted-foreground">AES Motoru</dt>
						<dd className="font-medium text-foreground">
							{packet.aesEngine
								? AES_ENGINE_LABELS[packet.aesEngine]
								: "Kullanılmıyor"}
						</dd>
					</div>

					{packet.nonceBase64 ? (
						<div className="flex items-center justify-between gap-2">
							<dt className="text-muted-foreground">Nonce (12 B)</dt>
							<dd className="flex min-w-0 items-center gap-1">
								<span className="truncate font-medium text-foreground">
									{packet.nonceBase64}
								</span>
								<CopyButton
									value={packet.nonceBase64}
									iconOnly
									variant="plain"
									label="Nonce değerini kopyala"
								/>
							</dd>
						</div>
					) : null}

					{packet.seq !== null ? (
						<div className="flex items-center justify-between gap-2">
							<dt className="text-muted-foreground">Sıra (seq)</dt>
							<dd className="font-medium text-foreground tabular-nums">
								{packet.seq}
							</dd>
						</div>
					) : null}

					<div className="flex items-center justify-between gap-2">
						<dt className="text-muted-foreground">Anahtar Türetme</dt>
						<dd className="font-medium text-foreground">HKDF-SHA256</dd>
					</div>

					<div className="flex items-center justify-between gap-2">
						<dt className="text-muted-foreground">Taşıma</dt>
						<dd className="font-medium text-foreground">WebSocket (ws://)</dd>
					</div>
				</dl>
				{isSecure && packet.gcmParts ? (
					<div className="space-y-1.5 pt-1">
						<Button
							type="button"
							variant="secondary"
							size="sm"
							onClick={() => {
								const result = simulateGcmTamper(packet);
								setTamperResult(
									result
										? `Bozulma simülasyonu: ${result.explanation} (${result.errorCode})`
										: "Bu çerçevede bozulma simülasyonu uygulanamaz.",
								);
							}}
						>
							Bozulma Simülasyonu
						</Button>
						{tamperResult ? (
							<p className="text-[13px] text-warning">{tamperResult}</p>
						) : null}
					</div>
				) : null}
			</section>
		</div>
	);
}
