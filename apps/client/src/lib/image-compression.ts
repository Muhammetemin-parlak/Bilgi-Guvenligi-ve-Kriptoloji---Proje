import { formatFileSize } from "./formatters.ts";

export interface ImageCompressionBaseOptions {
	readonly maxUploadBytes: number;
	readonly maxCompressedBytes: number;
	readonly quality: number;
	readonly outputFormat: string;
	readonly acceptedMimeTypes: readonly string[];
	/** Turkish hint listing accepted formats, e.g. "PNG, JPG veya WebP". */
	readonly acceptedFormatsHint?: string;
	/** Turkish noun used in the "compressed too large" error. */
	readonly subjectLabel?: string;
}

export interface FitImageOptions extends ImageCompressionBaseOptions {
	readonly mode: "fit";
	readonly maxWidth: number;
	readonly maxHeight: number;
}

export interface SquareCropImageOptions extends ImageCompressionBaseOptions {
	readonly mode: "square-crop";
	readonly targetDimension: number;
}

export type ImageCompressionOptions = FitImageOptions | SquareCropImageOptions;

export interface CompressedImageResult {
	dataUrl: string;
	originalBytes: number;
	compressedBytes: number;
	fileName: string;
	width: number;
	height: number;
}

export interface DecodedImage {
	source: CanvasImageSource;
	width: number;
	height: number;
	cleanup: () => void;
}

function loadHtmlImage(file: File): Promise<DecodedImage> {
	return new Promise((resolve, reject) => {
		const objectUrl = URL.createObjectURL(file);
		const img = new Image();

		img.onload = () => {
			resolve({
				source: img,
				width: img.naturalWidth || img.width,
				height: img.naturalHeight || img.height,
				cleanup: () => URL.revokeObjectURL(objectUrl),
			});
		};

		img.onerror = () => {
			URL.revokeObjectURL(objectUrl);
			reject(
				new Error("Görsel okunamadı. Lütfen geçerli bir görsel dosyası seçin."),
			);
		};

		img.src = objectUrl;
	});
}

async function decodeImageFile(file: File): Promise<DecodedImage> {
	if (typeof createImageBitmap === "function") {
		try {
			const bitmap = await createImageBitmap(file);
			return {
				source: bitmap,
				width: bitmap.width,
				height: bitmap.height,
				cleanup: () => bitmap.close(),
			};
		} catch {
			// Fall back to HTMLImageElement decoding when createImageBitmap fails.
		}
	}
	return loadHtmlImage(file);
}

function estimateBase64Bytes(dataUrl: string): number {
	const commaIndex = dataUrl.indexOf(",");
	const payload = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
	const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
	return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
}

function validateImageFile(
	file: File,
	options: ImageCompressionBaseOptions,
): void {
	const isAcceptedType =
		options.acceptedMimeTypes.includes(file.type) ||
		file.type.startsWith("image/");

	if (!isAcceptedType) {
		const hint = options.acceptedFormatsHint ?? "PNG, JPG veya WebP";
		throw new Error(
			`Desteklenmeyen görsel biçimi (${file.type || "bilinmiyor"}). Lütfen ${hint} görsel seçin.`,
		);
	}

	if (file.size > options.maxUploadBytes) {
		throw new Error(
			`Görsel çok büyük (${formatFileSize(file.size)}). En fazla ${formatFileSize(options.maxUploadBytes)} yüklenebilir.`,
		);
	}
}

export async function processAndCompressImage(
	file: File,
	options: ImageCompressionOptions,
): Promise<CompressedImageResult> {
	validateImageFile(file, options);

	const decoded = await decodeImageFile(file);

	try {
		const { source, width: naturalWidth, height: naturalHeight } = decoded;
		if (naturalWidth <= 0 || naturalHeight <= 0) {
			throw new Error(
				"Görsel boyutları geçersiz. Lütfen başka bir görsel seçin.",
			);
		}

		let outWidth: number;
		let outHeight: number;
		let sx = 0;
		let sy = 0;
		let sWidth = naturalWidth;
		let sHeight = naturalHeight;

		if (options.mode === "square-crop") {
			const minDim = Math.min(naturalWidth, naturalHeight);
			sx = Math.floor((naturalWidth - minDim) / 2);
			sy = Math.floor((naturalHeight - minDim) / 2);
			sWidth = minDim;
			sHeight = minDim;
			outWidth = options.targetDimension;
			outHeight = options.targetDimension;
		} else {
			const scale = Math.min(
				options.maxWidth / naturalWidth,
				options.maxHeight / naturalHeight,
				1,
			);
			outWidth = Math.max(1, Math.round(naturalWidth * scale));
			outHeight = Math.max(1, Math.round(naturalHeight * scale));
		}

		const canvas = document.createElement("canvas");
		canvas.width = outWidth;
		canvas.height = outHeight;

		const ctx = canvas.getContext("2d");
		if (!ctx) {
			throw new Error("Görsel işleme bağlamı oluşturulamadı.");
		}

		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(source, sx, sy, sWidth, sHeight, 0, 0, outWidth, outHeight);

		let dataUrl = "";
		try {
			dataUrl = canvas.toDataURL(options.outputFormat, options.quality);
		} catch {
			dataUrl = "";
		}
		if (!dataUrl.startsWith(`data:${options.outputFormat}`)) {
			dataUrl = canvas.toDataURL("image/jpeg", options.quality);
		}

		const compressedBytes = estimateBase64Bytes(dataUrl);
		if (compressedBytes > options.maxCompressedBytes) {
			const subject = options.subjectLabel ?? "görsel";
			throw new Error(
				`Sıkıştırılan ${subject} boyutu sınırı aşıyor (${formatFileSize(compressedBytes)} > ${formatFileSize(options.maxCompressedBytes)}). Lütfen daha küçük bir görsel seçin.`,
			);
		}

		return {
			dataUrl,
			originalBytes: file.size,
			compressedBytes,
			fileName: file.name,
			width: outWidth,
			height: outHeight,
		};
	} finally {
		decoded.cleanup();
	}
}
