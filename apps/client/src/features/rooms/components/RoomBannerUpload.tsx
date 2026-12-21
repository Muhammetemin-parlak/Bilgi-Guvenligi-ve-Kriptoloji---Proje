import { Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { Badge, Button, FileUpload } from "@/components/ui";
import { useImageUpload } from "@/hooks";
import { formatFileSize } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import {
	type CompressedBannerResult,
	processAndCompressBanner,
	ROOM_BANNER_CONFIG,
} from "../lib/banner-compression";

export interface RoomBannerUploadProps {
	value?: string;
	onChange: (dataUrl: string) => void;
	disabled?: boolean;
	className?: string;
}

interface BannerMeta {
	/** Data URL this metadata was produced for; stale metadata is ignored. */
	dataUrl: string;
	fileName: string;
	compressedBytes: number;
}

export function RoomBannerUpload({
	value,
	onChange,
	disabled = false,
	className,
}: RoomBannerUploadProps) {
	const [meta, setMeta] = useState<BannerMeta | null>(null);

	const activeMeta = meta?.dataUrl === value ? meta : null;

	const applyResult = useCallback(
		(result: CompressedBannerResult) => {
			setMeta({
				dataUrl: result.dataUrl,
				fileName: result.fileName,
				compressedBytes: result.compressedBytes,
			});
			onChange(result.dataUrl);
		},
		[onChange],
	);

	const clearBanner = useCallback(() => {
		setMeta(null);
		onChange("");
	}, [onChange]);

	const {
		fileInputRef,
		isProcessing: isCompressing,
		error,
		runCompress,
		handleInputChange,
		handleClear,
		openPicker,
	} = useImageUpload({
		compress: processAndCompressBanner,
		onSuccess: applyResult,
		onClear: clearBanner,
		disabled,
		fallbackError: "Afiş görseli işlenemedi.",
	});

	const handleUpload = async (
		file: File,
		{
			onProgress,
			signal,
		}: { onProgress: (percent: number) => void; signal: AbortSignal },
	) => {
		if (disabled) {
			return;
		}
		const result = await runCompress(file);
		if (signal.aborted) {
			return;
		}
		onProgress(100);
		applyResult(result);
	};

	if (!value) {
		return (
			<div className={cn("space-y-2", className)}>
				<div className="flex items-center justify-between gap-2 text-sm">
					<span className="font-medium text-foreground">Afiş Görseli</span>
					<span className="text-muted-foreground">İsteğe bağlı</span>
				</div>

				<FileUpload
					accept="image/png,image/jpeg,image/webp"
					multiple={false}
					maxSize={ROOM_BANNER_CONFIG.MAX_UPLOAD_BYTES}
					disabled={disabled || isCompressing}
					label="Afiş görseli yükle"
					description="PNG, JPG veya WebP · En fazla 8 MB"
					browseLabel="Göz at"
					onUpload={handleUpload}
				/>

				{isCompressing ? (
					<p className="text-sm text-muted-foreground">
						Afiş görseli sıkıştırılıyor...
					</p>
				) : null}

				{error ? (
					<p className="text-sm text-destructive" role="alert">
						{error}
					</p>
				) : null}
			</div>
		);
	}

	return (
		<div className={cn("space-y-2", className)}>
			<div className="flex items-center justify-between gap-2 text-sm">
				<span className="font-medium text-foreground">Afiş Görseli</span>
				<span className="text-muted-foreground">İsteğe bağlı</span>
			</div>

			<input
				ref={fileInputRef}
				type="file"
				accept="image/png,image/jpeg,image/webp"
				className="hidden"
				disabled={disabled || isCompressing}
				onChange={handleInputChange}
			/>

			<div className="overflow-hidden rounded-xl border border-border bg-surface-1">
				<div className="relative h-28 w-full overflow-hidden bg-surface-2">
					<img
						src={resolveRelayAssetUrl(value)}
						alt="Oda afişi önizlemesi"
						className="h-full w-full object-cover"
					/>
					<div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/75 via-black/25 to-transparent" />
					<div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
						<span className="truncate text-sm font-medium text-white">
							{activeMeta?.fileName || "Yüklenen Afiş"}
						</span>
						<Badge size="md" tone="neutral" outline>
							{activeMeta
								? formatFileSize(activeMeta.compressedBytes)
								: "Özel afiş"}
						</Badge>
					</div>
				</div>

				<div className="flex items-center justify-between gap-2 border-t border-border bg-surface-1 p-2">
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onClick={openPicker}
						disabled={disabled || isCompressing}
					>
						Görseli Değiştir
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={handleClear}
						disabled={disabled || isCompressing}
						className="text-destructive hover:bg-destructive/15 hover:text-destructive"
					>
						<Trash2 className="h-4 w-4" />
						<span>Kaldır</span>
					</Button>
				</div>
			</div>

			{isCompressing ? (
				<p className="text-sm text-muted-foreground">
					Afiş görseli sıkıştırılıyor...
				</p>
			) : null}

			{error ? (
				<p className="text-sm text-destructive" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
