import { Image as ImageIcon, Radar } from "lucide-react";
import { memo, type ReactNode } from "react";
import { Badge, Button } from "@/components/ui";
import {
	useTransferImageDimensions,
	useTransferThumbnailUrl,
} from "@/features/files";
import { cn } from "@/lib/utils";
import type { FileTransferItem } from "@/types/domain";

export interface ImageCollageProps {
	images: FileTransferItem[];
	onOpenGallery: (images: FileTransferItem[], initialIndex: number) => void;
	onInspect?: (transferId: string) => void;
}

interface ImageCollageCellProps {
	item: FileTransferItem;
	index: number;
	images: FileTransferItem[];
	single?: boolean;
	roundedClass: string;
	overlay?: ReactNode;
	className?: string;
	onOpenGallery: (images: FileTransferItem[], initialIndex: number) => void;
	onInspect?: (transferId: string) => void;
}

const ImageCollageCell = memo(function ImageCollageCell({
	item,
	index,
	images,
	single = false,
	roundedClass,
	overlay,
	className,
	onOpenGallery,
	onInspect,
}: ImageCollageCellProps) {
	const previewUrl = useTransferThumbnailUrl(item.transferId);
	const dimensions = useTransferImageDimensions(item.transferId);
	const isPendingOrTransferring =
		item.status === "pending" || item.status === "transferring";
	const isTransferring = item.status === "transferring";

	return (
		<div
			data-entry-id={index > 0 ? item.transferId : undefined}
			className={cn(
				"group/cell relative overflow-hidden",
				single ? "w-fit max-w-full" : "h-full min-h-0 w-full",
				roundedClass,
				isPendingOrTransferring && "box-shimmer",
				className,
			)}
		>
			{previewUrl ? (
				<button
					type="button"
					onClick={() => onOpenGallery(images, index)}
					aria-label={`${item.fileName} görselini büyüt`}
					className="block h-full w-full cursor-zoom-in overflow-hidden border-0 bg-surface-2/60 p-0"
				>
					<img
						src={previewUrl}
						alt={item.description || item.fileName}
						width={single ? dimensions?.width : undefined}
						height={single ? dimensions?.height : undefined}
						loading="lazy"
						decoding="async"
						className={cn(
							"transition-opacity",
							single
								? "h-auto max-h-80 w-auto max-w-full rounded-2xl object-contain sm:max-h-96 sm:max-w-md"
								: "h-full w-full object-cover",
							isPendingOrTransferring && "opacity-75",
						)}
					/>
				</button>
			) : (
				<div
					className={cn(
						"flex h-full min-h-32 w-full flex-col items-center justify-center gap-1.5 bg-surface-2/60 text-[13px] text-muted-foreground",
						single && "h-40 w-56",
					)}
				>
					<ImageIcon className="h-6 w-6" />
					<span>Görsel hazırlanıyor...</span>
				</div>
			)}

			{isTransferring ? (
				<div className="pointer-events-none absolute bottom-2 left-2 z-10">
					<Badge size="md" tone="neutral">
						%{Math.round(item.progress)}
					</Badge>
				</div>
			) : item.description && !overlay ? (
				<div className="pointer-events-none absolute bottom-2 left-2 z-10">
					<Badge size="md" tone="info" pill outline>
						ALT
					</Badge>
				</div>
			) : null}

			{overlay}

			{onInspect && item.status === "completed" ? (
				<div className="pointer-events-none absolute top-2 right-2 z-20 opacity-0 transition-opacity group-hover/cell:pointer-events-auto group-hover/cell:opacity-100 group-focus-within/cell:pointer-events-auto group-focus-within/cell:opacity-100">
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onClick={() => onInspect(item.transferId)}
						aria-label="Aktarım çerçevesini incele"
						title="Çerçeveyi incele"
						className="h-7 w-7 px-0"
					>
						<Radar className="h-3.5 w-3.5" />
					</Button>
				</div>
			) : null}
		</div>
	);
});

export const ImageCollage = memo(function ImageCollage({
	images,
	onOpenGallery,
	onInspect,
}: ImageCollageProps) {
	const count = images.length;
	if (count === 0) return null;

	const renderCell = (
		index: number,
		roundedClass: string,
		options: { single?: boolean; overlay?: ReactNode; className?: string } = {},
	) => {
		const item = images[index];
		if (!item) return null;

		return (
			<ImageCollageCell
				key={item.transferId}
				item={item}
				index={index}
				images={images}
				single={options.single === true}
				roundedClass={roundedClass}
				overlay={options.overlay}
				className={options.className}
				onOpenGallery={onOpenGallery}
				onInspect={onInspect}
			/>
		);
	};

	if (count === 1) {
		return (
			<div className="w-fit max-w-full">
				{renderCell(0, "rounded-2xl", { single: true })}
			</div>
		);
	}

	if (count === 2) {
		return (
			<div className="grid h-64 w-full max-w-lg grid-cols-2 gap-1 sm:h-72">
				{renderCell(0, "rounded-l-2xl")}
				{renderCell(1, "rounded-r-2xl")}
			</div>
		);
	}

	if (count === 3) {
		return (
			<div className="grid h-72 w-full max-w-lg grid-cols-2 gap-1 sm:h-80">
				{renderCell(0, "rounded-l-2xl")}
				<div className="grid h-full min-h-0 grid-rows-2 gap-1">
					{renderCell(1, "rounded-tr-2xl")}
					{renderCell(2, "rounded-br-2xl")}
				</div>
			</div>
		);
	}

	const moreOverlay =
		count >= 5 ? (
			<button
				type="button"
				onClick={() => onOpenGallery(images, 3)}
				aria-label={`+${count - 3} görseli daha görüntüle`}
				className="absolute inset-0 z-10 flex cursor-pointer flex-col items-center justify-center border-0 bg-black/70 backdrop-blur-xs transition-colors hover:bg-black/60"
			>
				<span className="text-2xl font-semibold text-white">+{count - 3}</span>
				<span className="text-[13px] text-white/85">daha</span>
			</button>
		) : undefined;

	return (
		<div className="grid h-72 w-full max-w-lg grid-cols-2 grid-rows-2 gap-1 sm:h-80">
			{renderCell(0, "rounded-tl-2xl")}
			{renderCell(1, "rounded-tr-2xl")}
			{renderCell(2, "rounded-bl-2xl")}
			{renderCell(3, "rounded-br-2xl", { overlay: moreOverlay })}
		</div>
	);
});
