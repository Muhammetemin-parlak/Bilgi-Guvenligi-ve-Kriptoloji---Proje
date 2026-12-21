const MAX_CONCURRENT_THUMBNAILS = 3;
const DEFAULT_THUMBNAIL_QUALITY = 0.82;

export interface GeneratedThumbnail {
	url: string;
	width: number;
	height: number;
	/** True when the source image did not need downsampling (small, GIF, or SVG). */
	isOriginal: boolean;
}

type QueueTask = () => void;

const taskQueue: QueueTask[] = [];
let activeTaskCount = 0;

function runWithConcurrencyLimit<T>(work: () => Promise<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const start = () => {
			activeTaskCount += 1;
			work()
				.then(resolve, reject)
				.finally(() => {
					activeTaskCount -= 1;
					const next = taskQueue.shift();
					if (next) {
						next();
					}
				});
		};

		if (activeTaskCount < MAX_CONCURRENT_THUMBNAILS) {
			start();
		} else {
			taskQueue.push(start);
		}
	});
}

function shouldKeepOriginalFormat(mimeType: string): boolean {
	const normalized = mimeType.toLowerCase();
	return normalized === "image/gif" || normalized === "image/svg+xml";
}

async function encodeBitmapToWebpBlob(
	bitmap: ImageBitmap,
	targetWidth: number,
	targetHeight: number,
	quality: number,
): Promise<Blob | null> {
	if (typeof OffscreenCanvas !== "undefined") {
		const offscreen = new OffscreenCanvas(targetWidth, targetHeight);
		const ctx = offscreen.getContext("2d", { alpha: true });
		if (ctx) {
			ctx.imageSmoothingEnabled = true;
			ctx.imageSmoothingQuality = "medium";
			ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
			return offscreen.convertToBlob({ type: "image/webp", quality });
		}
	}

	if (typeof document === "undefined") {
		return null;
	}

	const canvas = document.createElement("canvas");
	canvas.width = targetWidth;
	canvas.height = targetHeight;
	const ctx = canvas.getContext("2d", { alpha: true });
	if (!ctx) {
		canvas.width = 0;
		canvas.height = 0;
		return null;
	}

	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "medium";
	ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

	try {
		return await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(resolve, "image/webp", quality);
		});
	} finally {
		canvas.width = 0;
		canvas.height = 0;
	}
}

/**
 * Downsamples a raster image Blob/File to a WebP thumbnail object URL using a
 * concurrency-limited queue so multi-image drops and history loads do not stall
 * the main thread. Returns `isOriginal: true` (with empty `url`) when the image
 * is already within `maxDimension` or is an animated GIF / SVG.
 */
export function generateImageThumbnail(
	file: Blob,
	maxDimension: number,
	mimeType?: string,
	quality = DEFAULT_THUMBNAIL_QUALITY,
): Promise<GeneratedThumbnail | null> {
	const resolvedMime = mimeType ?? file.type ?? "";
	if (
		typeof URL === "undefined" ||
		typeof URL.createObjectURL !== "function" ||
		typeof createImageBitmap !== "function" ||
		!resolvedMime.startsWith("image/") ||
		shouldKeepOriginalFormat(resolvedMime)
	) {
		return Promise.resolve(null);
	}

	return runWithConcurrencyLimit(async () => {
		let bitmap: ImageBitmap | null = null;
		try {
			bitmap = await createImageBitmap(file);
			const { width, height } = bitmap;

			if (width <= maxDimension && height <= maxDimension) {
				bitmap.close();
				bitmap = null;
				return { url: "", width, height, isOriginal: true };
			}

			const scale = Math.min(maxDimension / width, maxDimension / height);
			const targetWidth = Math.max(1, Math.round(width * scale));
			const targetHeight = Math.max(1, Math.round(height * scale));

			const blob = await encodeBitmapToWebpBlob(
				bitmap,
				targetWidth,
				targetHeight,
				quality,
			);
			bitmap.close();
			bitmap = null;

			if (!blob) {
				return { url: "", width, height, isOriginal: true };
			}

			return {
				url: URL.createObjectURL(blob),
				width,
				height,
				isOriginal: false,
			};
		} catch {
			bitmap?.close();
			return null;
		}
	});
}
