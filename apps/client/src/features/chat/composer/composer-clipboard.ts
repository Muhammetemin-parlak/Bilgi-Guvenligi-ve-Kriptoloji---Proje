/**
 * Returns true when a DragEvent DataTransfer carries at least one file item,
 * preventing plain text drags from opening the file drop overlay.
 */
export function hasFilesInDataTransfer(
	dataTransfer: DataTransfer | null,
): boolean {
	if (!dataTransfer) {
		return false;
	}
	if (dataTransfer.types && Array.from(dataTransfer.types).includes("Files")) {
		return true;
	}
	if (dataTransfer.items && dataTransfer.items.length > 0) {
		for (let i = 0; i < dataTransfer.items.length; i += 1) {
			if (dataTransfer.items[i]?.kind === "file") {
				return true;
			}
		}
	}
	return Boolean(dataTransfer.files && dataTransfer.files.length > 0);
}

/**
 * Extracts File objects from a clipboard or drag-and-drop DataTransfer.
 * Inspects `files` first and falls back to `items` for pasted screenshot blobs.
 */
export function extractFilesFromDataTransfer(
	dataTransfer: DataTransfer | null,
): File[] {
	if (!dataTransfer) {
		return [];
	}

	const files: File[] = [];
	if (dataTransfer.files && dataTransfer.files.length > 0) {
		for (let i = 0; i < dataTransfer.files.length; i += 1) {
			const file = dataTransfer.files[i];
			if (file) {
				files.push(file);
			}
		}
		return files;
	}

	if (dataTransfer.items && dataTransfer.items.length > 0) {
		for (let i = 0; i < dataTransfer.items.length; i += 1) {
			const item = dataTransfer.items[i];
			if (item?.kind === "file") {
				const file = item.getAsFile();
				if (file) {
					files.push(file);
				}
			}
		}
	}

	return files;
}
