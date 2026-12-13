import { Files, Image as ImageIcon, RotateCw, X } from "lucide-react";
import { memo } from "react";
import { ErrorStatusTrigger } from "@/components/ErrorHoverCard";
import { Button } from "@/components/ui";
import { isImageFile } from "@/lib/file-classification";
import { formatFileSize } from "@/lib/formatters";
import type { FileTransferItem } from "@/types/domain";
import { TransferCardFrame } from "./TransferCardFrame";

export interface FailedUploadBatchCardProps {
	items: FileTransferItem[];
	onRetryAll?: () => void;
	onDismissAll?: () => void;
}

export const FailedUploadBatchCard = memo(function FailedUploadBatchCard({
	items,
	onRetryAll,
	onDismissAll,
}: FailedUploadBatchCardProps) {
	if (items.length === 0) {
		return null;
	}

	const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
	const allImages = items.every((item) =>
		isImageFile(item.fileName, item.mimeType),
	);
	const Icon = allImages ? ImageIcon : Files;
	const noun = allImages ? "görsel" : "dosya";
	const title = `${items.length} ${noun} · ${formatFileSize(totalBytes)}`;
	const reason = items[0]?.errorReason ?? "Aktarım başarısız oldu.";

	return (
		<TransferCardFrame
			icon={<Icon className="h-5 w-5" />}
			iconBoxClassName="bg-destructive/12 text-destructive"
			actions={
				<div className="flex shrink-0 items-center gap-1.5">
					{onRetryAll ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={onRetryAll}
							aria-label="Tümünü tekrar dene"
							title="Tümünü tekrar dene"
							className="size-9 p-0 text-muted-foreground hover:text-foreground"
						>
							<RotateCw className="h-4 w-4" />
						</Button>
					) : null}
					{onDismissAll ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={onDismissAll}
							aria-label="Başarısız aktarımları kaldır"
							title="Tümünü kaldır"
							className="size-9 p-0 text-muted-foreground hover:text-destructive"
						>
							<X className="h-4 w-4" />
						</Button>
					) : null}
				</div>
			}
		>
			<p className="truncate text-sm font-medium text-foreground" title={title}>
				{title}
			</p>
			<div className="mt-0.5 flex items-center gap-1.5 text-[13px]">
				<ErrorStatusTrigger
					reason={reason}
					label="Aktarım başarısız"
					className="max-w-full cursor-pointer gap-1.5 font-medium text-destructive/90 hover:text-destructive hover:opacity-100"
				/>
			</div>
		</TransferCardFrame>
	);
});
