import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import type {
	MouseEvent as ReactMouseEvent,
	ReactNode,
	RefObject,
} from "react";
import { Button } from "@/components/ui";

export const LIGHTBOX_CAPSULE_BUTTON_CLASS =
	"h-9 w-9 rounded-lg text-white/80 transition-colors hover:bg-surface-3 hover:text-white";

export interface LightboxShellProps {
	open: boolean;
	title: string;
	onClose: () => void;
	hasMultiple: boolean;
	isZoomed: boolean;
	onToggleZoom: (event?: ReactMouseEvent) => void;
	onPrev: () => void;
	onNext: () => void;
	openChangeRef: RefObject<{ open: boolean; at: number }>;
	imageContainerRef: RefObject<HTMLDivElement | null>;
	stageClassName?: string;
	toolbarActions?: ReactNode;
	toolbarOverlay?: ReactNode;
	filmstrip?: ReactNode;
	children: ReactNode;
}

export function LightboxShell({
	open,
	title,
	onClose,
	hasMultiple,
	isZoomed,
	onToggleZoom,
	onPrev,
	onNext,
	openChangeRef,
	imageContainerRef,
	stageClassName = "p-8 sm:p-12 md:p-16",
	toolbarActions,
	toolbarOverlay,
	filmstrip,
	children,
}: LightboxShellProps) {
	const showNavigation = hasMultiple && !isZoomed;

	return (
		<DialogPrimitive.Root
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) {
					onClose();
				}
			}}
		>
			{open ? (
				<DialogPrimitive.Portal>
					<DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:pointer-events-none" />

					<DialogPrimitive.Content
						className="fixed inset-0 z-[61] flex flex-col items-center justify-center overflow-hidden p-0 outline-none select-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:pointer-events-none"
						aria-describedby={undefined}
						onOpenAutoFocus={(event) => event.preventDefault()}
						onPointerDownOutside={(event) => {
							if (
								!openChangeRef.current.open ||
								event.detail.originalEvent.timeStamp < openChangeRef.current.at
							) {
								event.preventDefault();
							}
						}}
					>
						<DialogPrimitive.Title className="sr-only">
							{title}
						</DialogPrimitive.Title>

						{/* Floating top-right actions */}
						<div className="absolute top-6 right-6 z-50 flex items-start gap-2.5 sm:top-8 sm:right-8">
							<div className="relative">
								<div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-surface-1/90 p-1 shadow-2xl backdrop-blur-md">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={onToggleZoom}
										className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
										style={{ paddingInline: 0 }}
										aria-label={isZoomed ? "Uzaklaştır" : "Yakınlaştır"}
										title={isZoomed ? "Uzaklaştır" : "Yakınlaştır"}
									>
										{isZoomed ? (
											<ZoomOut className="h-5 w-5" />
										) : (
											<ZoomIn className="h-5 w-5" />
										)}
									</Button>
									{toolbarActions}
								</div>

								{toolbarOverlay}
							</div>

							<div className="flex items-center rounded-xl border border-white/10 bg-surface-1/90 p-1 shadow-2xl backdrop-blur-md">
								<DialogPrimitive.Close asChild>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
										style={{ paddingInline: 0 }}
										aria-label="Kapat"
										title="Kapat (Esc)"
									>
										<X className="h-5 w-5" />
									</Button>
								</DialogPrimitive.Close>
							</div>
						</div>

						{/* Centered image stage */}
						<div
							ref={imageContainerRef}
							className={`relative flex size-full flex-col items-center justify-center overflow-hidden ${stageClassName}`}
						>
							<button
								type="button"
								tabIndex={-1}
								aria-label="Önizlemeyi kapat"
								onClick={onClose}
								className="absolute inset-0 cursor-default"
							/>

							{showNavigation ? (
								<div className="absolute top-1/2 left-4 z-20 -translate-y-1/2 rounded-xl border border-white/10 bg-surface-1/90 p-1 shadow-2xl backdrop-blur-md sm:left-6">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={onPrev}
										aria-label="Önceki görsel"
										title="Önceki (←)"
										className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
										style={{ paddingInline: 0 }}
									>
										<ChevronLeft className="h-5 w-5" />
									</Button>
								</div>
							) : null}

							<div className="relative z-10 flex max-w-[80vw] flex-col items-center justify-center">
								{children}
							</div>

							{showNavigation ? (
								<div className="absolute top-1/2 right-4 z-20 -translate-y-1/2 rounded-xl border border-white/10 bg-surface-1/90 p-1 shadow-2xl backdrop-blur-md sm:right-6">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={onNext}
										aria-label="Sonraki görsel"
										title="Sonraki (→)"
										className={LIGHTBOX_CAPSULE_BUTTON_CLASS}
										style={{ paddingInline: 0 }}
									>
										<ChevronRight className="h-5 w-5" />
									</Button>
								</div>
							) : null}
						</div>

						{filmstrip ? (
							<div className="absolute bottom-5 left-1/2 z-30 max-w-[90vw] -translate-x-1/2 rounded-2xl border border-white/10 bg-surface-1/90 p-1.5 shadow-2xl backdrop-blur-md sm:bottom-6">
								{filmstrip}
							</div>
						) : null}
					</DialogPrimitive.Content>
				</DialogPrimitive.Portal>
			) : null}
		</DialogPrimitive.Root>
	);
}
