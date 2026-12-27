import {
	Download,
	Info,
	Radar,
	RotateCw,
	ShieldAlert,
	ShieldCheck,
	X,
} from "lucide-react";
import { memo, useState } from "react";
import { DetailsPopoverContent } from "@/components/DetailsPopoverContent";
import { ErrorStatusTrigger } from "@/components/ErrorHoverCard";
import {
	Button,
	CopyButton,
	Popover,
	PopoverAnchor,
	PopoverTrigger,
	Progress,
} from "@/components/ui";
import { allowMissingFileSignature } from "@/lib/app-config";
import { formatTransferSecurityMode } from "@/lib/crypto-labels";
import { getFileIconVisual } from "@/lib/file-visuals";
import { formatFileSize, formatHexGroups, formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { FileTransferItem } from "@/types/domain";
import {
	useHasTransferBlob,
	useTransferThumbnailUrl,
} from "../store/transfer-blob-registry";
import { TransferCardFrame } from "./TransferCardFrame";

export { type FileIconVisual, getFileIconVisual } from "@/lib/file-visuals";

export interface FileTransferCardProps {
	item: FileTransferItem;
	isOwn: boolean;
	embedded?: boolean;
	canSaveLocal?: boolean;
	onDownload?: (transferId: string) => void;
	onInspect?: (transferId: string) => void;
	onCancel?: (transferId: string) => void;
	onRetry?: (transferId: string) => void;
}

export const FileTransferCard = memo(function FileTransferCard({
	item,
	isOwn,
	embedded = false,
	canSaveLocal = false,
	onDownload,
	onInspect,
	onCancel,
	onRetry,
}: FileTransferCardProps) {
	const [showDetails, setShowDetails] = useState(false);

	const { Icon, boxClass } = getFileIconVisual(item.fileName, item.mimeType);
	const isSecure = item.mode === "SECURE";
	const isTransferring = item.status === "transferring";
	const isCompleted = item.status === "completed";
	const isFailed = item.status === "failed";
	const previewUrl = useTransferThumbnailUrl(item.transferId);
	const hasLocalBlob = useHasTransferBlob(item.transferId);
	const authorVerification = item.authorVerification;
	const authorBlocked =
		!isOwn &&
		(authorVerification === "invalid" ||
			(authorVerification === "missing" && !allowMissingFileSignature()) ||
			authorVerification === "pending");
	const canDownload =
		Boolean(onDownload) &&
		!authorBlocked &&
		(!isOwn || Boolean(canSaveLocal || hasLocalBlob));

	const modeLabel = isSecure ? "AES-128-GCM" : "Düz Metin";
	const subtitle = embedded
		? `${formatFileSize(item.sizeBytes)} · ${modeLabel}`
		: `${item.fromName} · ${formatFileSize(item.sizeBytes)} · ${modeLabel} · ${formatTime(item.timestamp)}`;

	const securityModeText = formatTransferSecurityMode(
		item.mode,
		item.aesEngine,
	);
	const statusText = isFailed
		? "Aktarım başarısız"
		: isCompleted
			? item.direction === "upload"
				? "Yüklendi"
				: "İndirildi"
			: "İndirilmeye hazır";

	return (
		<TransferCardFrame
			className="group/file"
			shimmer={isTransferring && !previewUrl}
			icon={<Icon className="h-5 w-5" />}
			iconBoxClassName={boxClass}
			header={
				previewUrl && !isFailed ? (
					<div
						className={cn(
							"relative mb-2.5 overflow-hidden rounded-xl border border-border/70 bg-surface-2/60",
							isTransferring && "box-shimmer",
						)}
					>
						<img
							src={previewUrl}
							alt={item.fileName}
							loading="lazy"
							decoding="async"
							className={cn(
								"max-h-56 w-full object-contain transition-opacity",
								isTransferring && "opacity-75",
							)}
						/>
					</div>
				) : null
			}
			actions={
				<div className="flex min-w-0 shrink-0 items-center gap-1.5">
					{!isTransferring ? (
						<Popover
							open={showDetails}
							onOpenChange={setShowDetails}
							modal={false}
						>
							<PopoverAnchor asChild>
								<div className="flex min-w-0 shrink-0 items-center gap-1.5">
									<div
										className={cn(
											"pointer-events-none flex items-center gap-1.5 opacity-0 transition-opacity group-hover/file:pointer-events-auto group-hover/file:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
											showDetails && "pointer-events-auto opacity-100",
										)}
									>
										<PopoverTrigger asChild>
											<Button
												type="button"
												variant="ghost"
												size="sm"
												aria-label="Dosya ayrıntıları"
												title="Dosya ayrıntıları"
												className="size-9 p-0 text-muted-foreground hover:text-foreground"
											>
												<Info className="h-4 w-4" />
											</Button>
										</PopoverTrigger>
										{onInspect ? (
											<Button
												type="button"
												variant="ghost"
												size="sm"
												onClick={() => onInspect(item.transferId)}
												aria-label="Aktarım çerçevesini incele"
												title="Çerçeveyi incele"
												className="size-9 p-0 text-muted-foreground hover:text-foreground"
											>
												<Radar className="h-4 w-4" />
											</Button>
										) : null}
									</div>
									{canDownload && !isFailed ? (
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => onDownload?.(item.transferId)}
											aria-label={
												isOwn || isCompleted
													? "Dosyayı kaydet"
													: "Dosyayı indir"
											}
											title={isOwn || isCompleted ? "Kaydet" : "İndir"}
											className="h-9 w-9 px-0 text-muted-foreground hover:text-foreground"
										>
											<Download className="h-3.5 w-3.5" />
										</Button>
									) : null}
								</div>
							</PopoverAnchor>
							<DetailsPopoverContent ariaLabel="Dosya ayrıntıları">
								<dt className="text-muted-foreground">Güvenlik Modu</dt>
								<dd className="min-w-0 truncate text-right font-medium text-foreground">
									{securityModeText}
								</dd>
								<dt className="text-muted-foreground">MIME Türü</dt>
								<dd
									className="min-w-0 truncate text-right text-foreground"
									title={item.mimeType}
								>
									{item.mimeType}
								</dd>
								<dt className="text-muted-foreground">SHA-256</dt>
								<dd className="flex min-w-0 items-center justify-end gap-1.5 text-foreground">
									<span className="min-w-0 truncate" title={item.sha256}>
										{item.sha256.slice(0, 16)}…
									</span>
									<CopyButton
										value={item.sha256}
										label="Kopyala"
										iconOnly
										variant="plain"
										className="-my-1.5 h-6 w-6 shrink-0"
									/>
								</dd>
								<dt className="text-muted-foreground">Durum</dt>
								<dd
									className={cn(
										"min-w-0 truncate text-right",
										isFailed ? "text-destructive" : "text-foreground",
									)}
								>
									{statusText}
								</dd>
								{isFailed && item.errorReason ? (
									<>
										<dt className="text-muted-foreground">Hata</dt>
										<dd className="min-w-0 break-words text-right text-destructive">
											{item.errorReason}
										</dd>
									</>
								) : null}
								{item.description ? (
									<>
										<dt className="text-muted-foreground">Açıklama</dt>
										<dd className="min-w-0 break-words text-right text-foreground">
											{item.description}
										</dd>
									</>
								) : null}
							</DetailsPopoverContent>
						</Popover>
					) : null}

					{isTransferring && onCancel ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => onCancel(item.transferId)}
							aria-label="Aktarımı iptal et"
							title="Aktarımı iptal et"
							className="size-9 p-0 text-muted-foreground hover:text-foreground"
						>
							<X className="h-4 w-4" />
						</Button>
					) : null}

					{isFailed && onRetry ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => onRetry(item.transferId)}
							aria-label="Aktarımı tekrar dene"
							title="Tekrar dene"
							className="size-9 p-0 text-muted-foreground hover:text-foreground"
						>
							<RotateCw className="h-4 w-4" />
						</Button>
					) : null}

					{isFailed && isOwn && onCancel ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => onCancel(item.transferId)}
							aria-label="Başarısız aktarımı kaldır"
							title="Kaldır"
							className="size-9 p-0 text-muted-foreground hover:text-destructive"
						>
							<X className="h-4 w-4" />
						</Button>
					) : null}
				</div>
			}
		>
			{canDownload && !isTransferring && !isFailed ? (
				<button
					type="button"
					onClick={() => onDownload?.(item.transferId)}
					className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:underline"
					title={item.fileName}
				>
					{item.fileName}
				</button>
			) : (
				<p
					className="truncate text-sm font-medium text-foreground"
					title={item.fileName}
				>
					{item.fileName}
				</p>
			)}

			{isTransferring ? (
				<div className="mt-1.5 flex items-center gap-2">
					<Progress value={Math.max(item.progress, 4)} className="flex-1" />
					<span className="shrink-0 text-[13px] text-muted-foreground">
						%{Math.round(item.progress)}
					</span>
				</div>
			) : isFailed ? (
				<div className="mt-0.5 flex items-center gap-1.5 text-[13px]">
					<ErrorStatusTrigger
						reason={item.errorReason ?? "Aktarım başarısız oldu."}
						label="Aktarım başarısız"
						className="max-w-full cursor-pointer gap-1.5 font-medium text-destructive/90 hover:text-destructive hover:opacity-100"
					/>
				</div>
			) : (
				<p className="mt-0.5 truncate text-[13px] text-muted-foreground">
					{subtitle}
				</p>
			)}

			{authorVerification && !isTransferring ? (
				<div className="mt-1">
					{authorVerification === "verified" ? (
						<p
							className="inline-flex items-center gap-1 text-[13px] font-medium text-success"
							title={item.senderFingerprintHex ?? undefined}
						>
							<ShieldCheck className="h-3.5 w-3.5" />
							Yazar imzası doğrulandı
							{item.senderFingerprintHex
								? ` · ${formatHexGroups(item.senderFingerprintHex.slice(0, 16))}`
								: ""}
						</p>
					) : authorVerification === "invalid" ? (
						<p className="inline-flex items-center gap-1 text-[13px] font-medium text-destructive">
							<ShieldAlert className="h-3.5 w-3.5" />
							Yazar imzası geçersiz — indirme engellendi
						</p>
					) : authorVerification === "missing" ? (
						<p
							className={cn(
								"inline-flex items-center gap-1 text-[13px] font-medium",
								allowMissingFileSignature()
									? "text-warning"
									: "text-muted-foreground",
							)}
						>
							<ShieldAlert className="h-3.5 w-3.5" />
							Yazar imzası yok
							{allowMissingFileSignature()
								? " — indirme uyarıyla açık"
								: " — indirme engellendi"}
						</p>
					) : (
						<p className="text-[13px] text-muted-foreground">
							Yazar imzası doğrulanıyor…
						</p>
					)}
				</div>
			) : null}
		</TransferCardFrame>
	);
});
