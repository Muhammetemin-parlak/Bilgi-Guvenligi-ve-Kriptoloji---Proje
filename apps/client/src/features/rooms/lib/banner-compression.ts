import { processAndCompressImage } from "../../../lib/image-compression.ts";

export interface CompressedBannerResult {
	dataUrl: string;
	originalBytes: number;
	compressedBytes: number;
	fileName: string;
	width: number;
	height: number;
}

export interface RoomBannerConfig {
	readonly MAX_UPLOAD_BYTES: number;
	readonly MAX_COMPRESSED_BYTES: number;
	readonly MAX_WIDTH: number;
	readonly MAX_HEIGHT: number;
	readonly COMPRESSION_QUALITY: number;
	readonly OUTPUT_FORMAT: string;
	readonly ACCEPTED_MIME_TYPES: readonly string[];
}

export const ROOM_BANNER_CONFIG = {
	MAX_UPLOAD_BYTES: 8 * 1024 * 1024,
	MAX_COMPRESSED_BYTES: 500 * 1024,
	MAX_WIDTH: 1200,
	MAX_HEIGHT: 480,
	COMPRESSION_QUALITY: 0.82,
	OUTPUT_FORMAT: "image/webp" as const,
	ACCEPTED_MIME_TYPES: [
		"image/png",
		"image/jpeg",
		"image/jpg",
		"image/webp",
	] as const,
} as const;

/** Resizes a banner image to fit the configured bounds and re-encodes it. */
export function processAndCompressBanner(
	file: File,
	config: RoomBannerConfig = ROOM_BANNER_CONFIG,
): Promise<CompressedBannerResult> {
	return processAndCompressImage(file, {
		mode: "fit",
		maxWidth: config.MAX_WIDTH,
		maxHeight: config.MAX_HEIGHT,
		maxUploadBytes: config.MAX_UPLOAD_BYTES,
		maxCompressedBytes: config.MAX_COMPRESSED_BYTES,
		quality: config.COMPRESSION_QUALITY,
		outputFormat: config.OUTPUT_FORMAT,
		acceptedMimeTypes: config.ACCEPTED_MIME_TYPES,
		acceptedFormatsHint: "PNG, JPG veya WebP",
		subjectLabel: "afiş",
	});
}
