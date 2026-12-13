import { Camera, Loader2, Trash2 } from "lucide-react";
import { type DragEvent, useCallback, useState } from "react";
import { Avatar, Button } from "@/components/ui";
import { useImageUpload } from "@/hooks";
import { cn } from "@/lib/utils";
import { processAndCompressAvatar } from "../lib/avatar-compression";

export interface AvatarUploadDropzoneProps {
	value?: string;
	displayName: string;
	onChange: (dataUrl: string) => void;
	disabled?: boolean;
	className?: string;
}

export function AvatarUploadDropzone({
	value,
	displayName,
	onChange,
	disabled = false,
	className,
}: AvatarUploadDropzoneProps) {
	const [isDragging, setIsDragging] = useState(false);

	const handleAvatarCompressed = useCallback(
		(result: { dataUrl: string }) => {
			onChange(result.dataUrl);
		},
		[onChange],
	);

	const clearAvatar = useCallback(() => {
		onChange("");
	}, [onChange]);

	const {
		fileInputRef,
		isProcessing,
		error,
		handleFile,
		handleInputChange,
		handleClear: handleRemove,
		openPicker,
	} = useImageUpload({
		compress: processAndCompressAvatar,
		onSuccess: handleAvatarCompressed,
		onClear: clearAvatar,
		disabled,
		fallbackError: "Profil fotoğrafı işlenemedi.",
	});

	const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
		if (disabled || isProcessing) {
			return;
		}
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		setIsDragging(true);
	};

	const handleDragLeave = () => {
		setIsDragging(false);
	};

	const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
		event.preventDefault();
		setIsDragging(false);
		if (disabled || isProcessing) {
			return;
		}
		const droppedFile = event.dataTransfer.files?.[0];
		if (droppedFile) {
			void handleFile(droppedFile);
		}
	};

	return (
		<div className={cn("space-y-2.5", className)}>
			<div className="space-y-0.5">
				<p className="text-sm font-medium text-foreground">Profil Fotoğrafı</p>
			</div>

			<input
				ref={fileInputRef}
				type="file"
				accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
				className="hidden"
				disabled={disabled || isProcessing}
				onChange={handleInputChange}
			/>

			<div className="flex items-center gap-3.5">
				<button
					type="button"
					onClick={openPicker}
					onDragOver={handleDragOver}
					onDragLeave={handleDragLeave}
					onDrop={handleDrop}
					disabled={disabled || isProcessing}
					aria-label="Profil fotoğrafı yükle"
					className={cn(
						"group relative inline-flex shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
						isDragging && "ring-2 ring-primary ring-offset-2",
					)}
				>
					<Avatar
						name={displayName || "Kullanıcı"}
						src={value || undefined}
						size="lg"
					/>
					<span
						aria-hidden="true"
						className={cn(
							"pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white transition-opacity",
							isProcessing || isDragging
								? "opacity-100"
								: "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
						)}
					>
						{isProcessing ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<Camera className="h-4 w-4" />
						)}
					</span>
				</button>

				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							variant="secondary"
							size="sm"
							onClick={openPicker}
							disabled={disabled || isProcessing}
						>
							{value ? "Fotoğrafı Değiştir" : "Fotoğraf Yükle"}
						</Button>

						{value ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={handleRemove}
								disabled={disabled || isProcessing}
								aria-label="Fotoğrafı kaldır"
								title="Fotoğrafı kaldır"
								className="h-8 w-8 px-0 text-destructive hover:bg-destructive/15 hover:text-destructive"
							>
								<Trash2 className="h-4 w-4" />
							</Button>
						) : null}
					</div>
				</div>
			</div>

			{error ? (
				<p className="text-sm text-destructive" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
