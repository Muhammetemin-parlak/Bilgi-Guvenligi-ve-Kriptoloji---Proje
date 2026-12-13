export { deriveMimeTypeFromFilename } from "../../../lib/file-classification.ts";

const fileIdMap = new WeakMap<File, string>();
const fileDescriptionMap = new WeakMap<File, string>();
let fileIdCounter = 0;

export function getFileId(file: File): string {
	let id = fileIdMap.get(file);
	if (!id) {
		fileIdCounter += 1;
		id = `staged-${file.size}-${file.lastModified}-${fileIdCounter}`;
		fileIdMap.set(file, id);
	}
	return id;
}

export function getFileDescription(file: File): string {
	return fileDescriptionMap.get(file) ?? "";
}

export function setFileDescription(file: File, description: string): void {
	const trimmed = description.trim();
	if (trimmed) {
		fileDescriptionMap.set(file, trimmed);
	} else {
		fileDescriptionMap.delete(file);
	}
}

export function copyFileMetadata(source: File, target: File): void {
	const existingId = fileIdMap.get(source);
	if (existingId) {
		fileIdMap.set(target, existingId);
	}
}
