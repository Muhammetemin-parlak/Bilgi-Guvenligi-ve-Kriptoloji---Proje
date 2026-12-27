import { Camera, Loader2, Trash2 } from "lucide-react";
import { type DragEvent, type ReactNode, useCallback, useState } from "react";
import { Avatar, Button } from "@/components/ui";
import { useImageUpload } from "@/hooks";
import { cn } from "@/lib/utils";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import { processAndCompressAvatar } from "../lib/avatar-compression";

export interface AvatarUploadDropzoneProps {
	value?: string;
	displayName: string;
	onChange: (dataUrl: string) => void;
	disabled?: boolean;
	className?: string;
	/**
	 * `default` shows the section label and action buttons beside the avatar.
	 * `inline` renders the avatar circle inline beside custom `children` (such as a nickname input).
	 */
	layout?: "default" | "inline";
	children?: ReactNode;
}

export function AvatarUploadDropzone({
	value,
	displayName,
	onChange,
	disabled = false,
	className,
	layout = "default",
	children,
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

	const avatarButton = (
		<button
			type="button"
			onClick={openPicker}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
			disabled={disabled || isProcessing}
			aria-label="Profil fotoğrafı seç"
			title="Profil fotoğrafı seç"
			className={cn(
				"group relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
				isDragging && "ring-2 ring-primary ring-offset-2",
			)}
		>
			<Avatar
				name={displayName || "Kullanıcı"}
				src={resolveRelayAssetUrl(value)}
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
	);

	return (
		<div
			className={cn(
				layout === "inline" ? "space-y-2" : "space-y-2.5",
				className,
			)}
		>
			{layout === "default" ? (
				<div className="space-y-0.5">
					<p className="text-sm font-medium text-foreground">
						Profil Fotoğrafı
					</p>
				</div>
			) : null}

			<input
				ref={fileInputRef}
				type="file"
				accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
				className="hidden"
				disabled={disabled || isProcessing}
				onChange={handleInputChange}
			/>

			{layout === "inline" ? (
				<div className="flex items-end gap-3">
					{avatarButton}
					<div className="min-w-0 flex-1">{children}</div>
					{value ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={disabled || isProcessing}
							onClick={handleRemove}
							aria-label="Profil fotoğrafını kaldır"
							title="Fotoğrafı kaldır"
							className="h-10 w-10 shrink-0 px-0 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
						>
							<Trash2 className="h-4 w-4" aria-hidden="true" />
						</Button>
					) : null}
				</div>
			) : (
				<div className="flex items-center gap-3.5">
					{avatarButton}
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
			)}

			{error ? (
				<p className="text-sm text-destructive" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
