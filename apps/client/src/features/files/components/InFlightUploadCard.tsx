import { Files, X } from "lucide-react";
import { memo } from "react";
import { Button, Progress } from "@/components/ui";
import { getFileIconVisual } from "@/lib/file-visuals";
import { formatFileSize } from "@/lib/formatters";
import type { FileTransferItem } from "@/types/domain";
import { TransferCardFrame } from "./TransferCardFrame";

export interface InFlightUploadCardProps {
	items: FileTransferItem[];
	onCancel?: () => void;
}

export const InFlightUploadCard = memo(function InFlightUploadCard({
	items,
	onCancel,
}: InFlightUploadCardProps) {
	if (items.length === 0) {
		return null;
	}

	const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
	const batchPercent =
		totalBytes > 0
			? items.reduce((sum, item) => sum + item.progress * item.sizeBytes, 0) /
				totalBytes
			: items.reduce((sum, item) => sum + item.progress, 0) / items.length;

	const isMultiple = items.length > 1;
	const firstItem = items[0];
	const title = isMultiple
		? `${items.length} dosya yükleniyor · ${formatFileSize(totalBytes)}`
		: `${firstItem.fileName} · ${formatFileSize(firstItem.sizeBytes)}`;

	const { Icon, boxClass } = isMultiple
		? { Icon: Files, boxClass: "bg-primary/15 text-primary" }
		: getFileIconVisual(firstItem.fileName, firstItem.mimeType);

	return (
		<TransferCardFrame
			shimmer
			className="select-none"
			icon={<Icon className="h-5 w-5" />}
			iconBoxClassName={boxClass}
			actions={
				onCancel ? (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={onCancel}
						aria-label="Yüklemeyi iptal et"
						title="Yüklemeyi iptal et"
						className="size-9 shrink-0 p-0 text-muted-foreground hover:text-foreground"
					>
						<X className="h-4 w-4" />
					</Button>
				) : null
			}
		>
			<div className="space-y-1.5">
				<div className="flex items-center justify-between gap-2 text-[13px]">
					<span className="truncate font-medium text-foreground" title={title}>
						{title}
					</span>
					<span className="shrink-0 text-muted-foreground">
						%{Math.max(Math.round(batchPercent), 1)}
					</span>
				</div>
				<Progress value={Math.max(batchPercent, 4)} />
			</div>
		</TransferCardFrame>
	);
});
