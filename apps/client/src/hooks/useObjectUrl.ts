import { useEffect, useState } from "react";

/**
 * Creates and revokes a browser Object URL for a `Blob` or `File`.
 * Safely no-ops when `URL.createObjectURL` is unavailable.
 */
export function useObjectUrl(blob: Blob | null, enabled = true): string | null {
	const [url, setUrl] = useState<string | null>(null);

	useEffect(() => {
		if (
			!enabled ||
			!blob ||
			typeof URL === "undefined" ||
			typeof URL.createObjectURL !== "function"
		) {
			setUrl(null);
			return;
		}
		const objectUrl = URL.createObjectURL(blob);
		setUrl(objectUrl);
		return () => {
			URL.revokeObjectURL(objectUrl);
		};
	}, [blob, enabled]);

	return url;
}
