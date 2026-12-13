import { type ChangeEvent, useCallback, useRef, useState } from "react";

export interface UseImageUploadOptions<T> {
	compress: (file: File) => Promise<T>;
	onSuccess: (result: T) => void;
	onClear: () => void;
	disabled?: boolean;
	fallbackError?: string;
}

export function useImageUpload<T>({
	compress,
	onSuccess,
	onClear,
	disabled = false,
	fallbackError = "Görsel işlenemedi.",
}: UseImageUploadOptions<T>) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [isProcessing, setIsProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const runCompress = useCallback(
		async (file: File): Promise<T> => {
			setError(null);
			setIsProcessing(true);
			try {
				return await compress(file);
			} catch (err) {
				const message =
					err instanceof Error && err.message ? err.message : fallbackError;
				setError(message);
				throw new Error(message);
			} finally {
				setIsProcessing(false);
			}
		},
		[compress, fallbackError],
	);

	const handleFile = useCallback(
		async (file: File | null | undefined) => {
			if (!file || disabled || isProcessing) return;
			try {
				const result = await runCompress(file);
				onSuccess(result);
			} catch {
				// Error is already surfaced via `error` state.
			}
		},
		[disabled, isProcessing, onSuccess, runCompress],
	);

	const handleInputChange = useCallback(
		(event: ChangeEvent<HTMLInputElement>) => {
			const file = event.target.files?.[0];
			event.target.value = "";
			if (file && !disabled) {
				void handleFile(file);
			}
		},
		[disabled, handleFile],
	);

	const handleClear = useCallback(() => {
		if (disabled || isProcessing) return;
		setError(null);
		onClear();
	}, [disabled, isProcessing, onClear]);

	const openPicker = useCallback(() => {
		fileInputRef.current?.click();
	}, []);

	return {
		fileInputRef,
		isProcessing,
		error,
		setError,
		runCompress,
		handleFile,
		handleInputChange,
		handleClear,
		openPicker,
	};
}
