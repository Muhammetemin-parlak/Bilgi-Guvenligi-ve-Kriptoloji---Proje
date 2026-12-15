import { useEffect, useState } from "react";

const DEFAULT_MAX_DIMENSION = 384;
const THUMBNAIL_QUALITY = 0.82;

function canUseObjectUrls(): boolean {
	return (
		typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
	);
}

function revokeObjectUrl(url: string | null): void {
	if (!url || !canUseObjectUrls()) {
		return;
	}
	URL.revokeObjectURL(url);
}

/**
 * Downsamples large images to a lightweight WebP thumbnail while keeping the
 * original aspect ratio. Non-bitmap files fall back to a direct object URL.
 */
async function createThumbnailObjectUrl(
	file: File,
	maxDim: number,
): Promise<string> {
	const directUrl = () => URL.createObjectURL(file);

	if (
		!file.type.startsWith("image/") ||
		typeof window === "undefined" ||
		!("createImageBitmap" in window)
	) {
		return directUrl();
	}

	try {
		const bitmap = await createImageBitmap(file);
		const { width, height } = bitmap;

		if (width <= maxDim && height <= maxDim) {
			bitmap.close();
			return directUrl();
		}

		const scale = Math.min(maxDim / width, maxDim / height);
		const targetWidth = Math.max(1, Math.round(width * scale));
		const targetHeight = Math.max(1, Math.round(height * scale));

		const canvas = document.createElement("canvas");
		canvas.width = targetWidth;
		canvas.height = targetHeight;
		const context = canvas.getContext("2d", { alpha: true });

		if (!context) {
			bitmap.close();
			return directUrl();
		}

		context.imageSmoothingEnabled = true;
		context.imageSmoothingQuality = "medium";
		context.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
		bitmap.close();

		const blob = await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(resolve, "image/webp", THUMBNAIL_QUALITY);
		});

		return blob ? URL.createObjectURL(blob) : directUrl();
	} catch {
		// Fall back to a direct object URL (e.g. SVG or unsupported bitmap).
		return directUrl();
	}
}

/**
 * Creates a staged attachment thumbnail and always revokes the generated
 * object URL when the file changes or the component unmounts.
 */
export function useStagedThumbnail(
	file: File | null,
	enabled = true,
): string | null {
	const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);

	useEffect(() => {
		if (!file || !enabled || !canUseObjectUrls()) {
			setThumbnailUrl(null);
			return;
		}

		let cancelled = false;
		let createdUrl: string | null = null;

		setThumbnailUrl(null);

		void createThumbnailObjectUrl(file, DEFAULT_MAX_DIMENSION)
			.then((url) => {
				if (cancelled) {
					revokeObjectUrl(url);
					return;
				}
				createdUrl = url;
				setThumbnailUrl(url);
			})
			.catch(() => {
				if (!cancelled) {
					setThumbnailUrl(null);
				}
			});

		return () => {
			cancelled = true;
			revokeObjectUrl(createdUrl);
			createdUrl = null;
		};
	}, [file, enabled]);

	return thumbnailUrl;
}
