import { processAndCompressImage } from "../../../lib/image-compression.ts";

export interface CompressedAvatarResult {
	dataUrl: string;
	originalBytes: number;
	compressedBytes: number;
	fileName: string;
}

export interface AvatarConfig {
	readonly MAX_UPLOAD_BYTES: number;
	readonly MAX_COMPRESSED_BYTES: number;
	readonly TARGET_DIMENSION: number;
	readonly COMPRESSION_QUALITY: number;
	readonly OUTPUT_FORMAT: string;
	readonly ACCEPTED_MIME_TYPES: readonly string[];
}

export const AVATAR_CONFIG = {
	MAX_UPLOAD_BYTES: 5 * 1024 * 1024,
	MAX_COMPRESSED_BYTES: 50 * 1024,
	TARGET_DIMENSION: 128,
	COMPRESSION_QUALITY: 0.82,
	OUTPUT_FORMAT: "image/webp" as const,
	ACCEPTED_MIME_TYPES: [
		"image/png",
		"image/jpeg",
		"image/jpg",
		"image/webp",
		"image/gif",
	] as const,
} as const;

/** Center-crops an avatar to a square and re-encodes it. */
export async function processAndCompressAvatar(
	file: File,
	config: AvatarConfig = AVATAR_CONFIG,
): Promise<CompressedAvatarResult> {
	const { dataUrl, originalBytes, compressedBytes, fileName } =
		await processAndCompressImage(file, {
			mode: "square-crop",
			targetDimension: config.TARGET_DIMENSION,
			maxUploadBytes: config.MAX_UPLOAD_BYTES,
			maxCompressedBytes: config.MAX_COMPRESSED_BYTES,
			quality: config.COMPRESSION_QUALITY,
			outputFormat: config.OUTPUT_FORMAT,
			acceptedMimeTypes: config.ACCEPTED_MIME_TYPES,
			acceptedFormatsHint: "PNG, JPG, WebP veya GIF",
			subjectLabel: "profil fotoğrafı",
		});
	return { dataUrl, originalBytes, compressedBytes, fileName };
}
