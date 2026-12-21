import { AnimatePresence, motion } from "motion/react";
import { type DragEvent, memo } from "react";
import { FileDropzone } from "@/components/ui";
import { MAX_STAGED_ATTACHMENTS } from "../composer/composer-validation";

export interface ChatDropOverlayProps {
	open: boolean;
	reduceMotion: boolean;
	onOverlayDrop: (event: DragEvent<HTMLDivElement>) => void;
	onFilesChange: (files: File[]) => void;
}

export const ChatDropOverlay = memo(function ChatDropOverlay({
	open,
	reduceMotion,
	onOverlayDrop,
	onFilesChange,
}: ChatDropOverlayProps) {
	return (
		<AnimatePresence>
			{open ? (
				<motion.div
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					transition={{ duration: 0.14 }}
					className="absolute inset-0 z-30 flex items-center justify-center bg-background/70 p-6 backdrop-blur-sm"
				>
					<motion.div
						initial={
							reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }
						}
						animate={{ opacity: 1, scale: 1 }}
						exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
						transition={{ duration: 0.16 }}
						onDrop={onOverlayDrop}
						className="w-full max-w-md"
					>
						<FileDropzone
							multiple
							maxFiles={MAX_STAGED_ATTACHMENTS}
							label="Dosyaları buraya bırakın"
							dropLabel="Mesaja eklemek için bırakın"
							description="Göndermeden önce önizleyip düzenleyebilirsiniz."
							note="Çoklu dosya ve görsel desteklenir"
							onFilesChange={onFilesChange}
						/>
					</motion.div>
				</motion.div>
			) : null}
		</AnimatePresence>
	);
});
