import {
	File,
	FileArchive,
	FileAudio,
	FileCode,
	FileImage,
	FileSpreadsheet,
	FileText,
	FileVideo,
	type LucideIcon,
} from "lucide-react";
import { classifyFile, type FileCategory } from "@/lib/file-classification";

export interface FileIconVisual {
	Icon: LucideIcon;
	boxClass: string;
}

const FILE_CATEGORY_VISUALS: Record<FileCategory, FileIconVisual> = {
	image: { Icon: FileImage, boxClass: "bg-sky-500/15 text-sky-400" },
	video: { Icon: FileVideo, boxClass: "bg-destructive/15 text-destructive" },
	audio: { Icon: FileAudio, boxClass: "bg-primary/15 text-primary" },
	spreadsheet: {
		Icon: FileSpreadsheet,
		boxClass: "bg-success/15 text-success",
	},
	archive: { Icon: FileArchive, boxClass: "bg-warning/15 text-warning" },
	code: { Icon: FileCode, boxClass: "bg-sky-500/15 text-sky-400" },
	document: { Icon: FileText, boxClass: "bg-primary/15 text-primary" },
	file: { Icon: File, boxClass: "bg-surface-3 text-foreground/80" },
};

export function getFileIconVisual(
	fileName: string,
	mimeType?: string,
): FileIconVisual {
	return FILE_CATEGORY_VISUALS[classifyFile(fileName, mimeType)];
}
