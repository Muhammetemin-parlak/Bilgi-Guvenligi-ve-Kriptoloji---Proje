import { ExternalLink } from "lucide-react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { DEFAULT_ZOOM_SCALE } from "./useLightboxControls";

export interface LightboxImageStageProps {
	previewUrl: string | null;
	alt: string;
	description?: string;
	isZoomed: boolean;
	pan: { x: number; y: number };
	zoomScale?: number;
	onToggleZoom: (event?: ReactMouseEvent) => void;
	onImageLoad?: (size: { width: number; height: number }) => void;
	onOpenInBrowser?: () => void;
	imageMaxClassName?: string;
	captionMaxClassName?: string;
	footerMeta?: ReactNode;
	emptyFallback?: ReactNode;
}

export function LightboxImageStage({
	previewUrl,
	alt,
	description,
	isZoomed,
	pan,
	zoomScale = DEFAULT_ZOOM_SCALE,
	onToggleZoom,
	onImageLoad,
	onOpenInBrowser,
	imageMaxClassName = "max-h-[78vh] max-w-[80vw]",
	captionMaxClassName = "max-w-xl",
	footerMeta,
	emptyFallback = null,
}: LightboxImageStageProps) {
	return (
		<>
			{previewUrl ? (
				<button
					type="button"
					onClick={onToggleZoom}
					aria-label={isZoomed ? "Görseli uzaklaştır" : "Görseli yakınlaştır"}
					className="flex items-center justify-center overflow-visible focus-visible:outline-none"
				>
					<img
						src={previewUrl}
						alt={alt}
						decoding="async"
						draggable={false}
						onLoad={
							onImageLoad
								? (event) =>
										onImageLoad({
											width: event.currentTarget.naturalWidth,
											height: event.currentTarget.naturalHeight,
										})
								: undefined
						}
						className={cn(
							imageMaxClassName,
							"rounded-md object-contain shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] select-none",
							isZoomed
								? "cursor-zoom-out transform-gpu will-change-transform"
								: "cursor-zoom-in",
						)}
						style={{
							transform: isZoomed
								? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomScale})`
								: "translate3d(0, 0, 0) scale(1)",
						}}
					/>
				</button>
			) : (
				emptyFallback
			)}

			{!isZoomed && previewUrl ? (
				<div className="mt-3.5 flex flex-col items-center gap-2">
					<div className="flex items-center gap-3">
						{onOpenInBrowser ? (
							<button
								type="button"
								onClick={onOpenInBrowser}
								className="inline-flex items-center gap-1.5 text-[13px] font-medium text-white/75 transition-colors hover:text-white hover:underline sm:text-sm"
							>
								<span>Tarayıcıda aç</span>
								<ExternalLink className="h-3.5 w-3.5 opacity-75" />
							</button>
						) : (
							<a
								href={previewUrl}
								target="_blank"
								rel="noopener noreferrer"
								onClick={(event) => event.stopPropagation()}
								className="inline-flex items-center gap-1.5 text-[13px] font-medium text-white/75 transition-colors hover:text-white hover:underline sm:text-sm"
							>
								<span>Tarayıcıda aç</span>
								<ExternalLink className="h-3.5 w-3.5 opacity-75" />
							</a>
						)}
						{footerMeta}
					</div>

					{description ? (
						<div
							className={cn(
								captionMaxClassName,
								"flex items-start gap-2 rounded-xl border border-white/10 bg-surface-1/80 px-3 py-1.5 text-[13px] text-white/85 backdrop-blur-md",
							)}
						>
							<Badge size="md" tone="info" pill outline className="shrink-0">
								ALT
							</Badge>
							<p className="break-words leading-snug">{description}</p>
						</div>
					) : null}
				</div>
			) : null}
		</>
	);
}
