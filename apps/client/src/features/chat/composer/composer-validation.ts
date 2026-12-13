import { formatFileSize } from "../../../lib/formatters.ts";

export const MAX_ATTACHMENT_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_STAGED_ATTACHMENTS = 10;

export interface FileValidationResult {
	accepted: File[];
	errors: string[];
}

export function validateIncomingFiles(
	incomingFiles: File[],
	existingCount: number,
): FileValidationResult {
	const accepted: File[] = [];
	const errors: string[] = [];

	for (const file of incomingFiles) {
		// Check file size limit
		if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
			errors.push(
				`"${file.name}" dosyası 100 MB sınırını aşıyor (${formatFileSize(file.size)}).`,
			);
			continue;
		}

		// Check maximum number of staged attachments
		if (existingCount + accepted.length >= MAX_STAGED_ATTACHMENTS) {
			errors.push(`En fazla ${MAX_STAGED_ATTACHMENTS} dosya eklenebilir.`);
			break;
		}

		accepted.push(file);
	}

	return { accepted, errors };
}
