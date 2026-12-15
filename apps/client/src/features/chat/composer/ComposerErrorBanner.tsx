import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui";

export interface ComposerErrorBannerProps {
	error: string | null;
	onDismiss: () => void;
}

export function ComposerErrorBanner({
	error,
	onDismiss,
}: ComposerErrorBannerProps) {
	if (!error) return null;

	return (
		<div
			role="alert"
			className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-[13px] text-destructive"
		>
			<span className="flex min-w-0 items-center gap-2">
				<AlertTriangle className="h-4 w-4 shrink-0" />
				<span className="min-w-0 break-words">{error}</span>
			</span>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={onDismiss}
				aria-label="Hata mesajını kapat"
				title="Kapat"
				className="h-7 w-7 shrink-0 px-0 text-destructive hover:bg-destructive/15 hover:text-destructive"
			>
				<X className="h-3.5 w-3.5" />
			</Button>
		</div>
	);
}
