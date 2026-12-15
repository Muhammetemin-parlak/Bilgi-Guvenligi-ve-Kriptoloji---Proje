import { ShieldAlert } from "lucide-react";
import {
	Button,
	Dialog,
	DialogClose,
	DialogContent,
	HoldToConfirm,
} from "@/components/ui";

export interface ConfirmDangerDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description: string;
	warningText: string;
	holdLabel: string;
	confirmedLabel: string;
	busyLabel?: string;
	cancelLabel?: string;
	isPending?: boolean;
	onConfirm: () => void;
	duration?: number;
}

export function ConfirmDangerDialog({
	open,
	onOpenChange,
	title,
	description,
	warningText,
	holdLabel,
	confirmedLabel,
	busyLabel,
	cancelLabel = "Vazgeç",
	isPending = false,
	onConfirm,
	duration = 1500,
}: ConfirmDangerDialogProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent title={title} description={description}>
				<div className="space-y-4">
					<div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5">
						<ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
						<p className="text-sm text-foreground">{warningText}</p>
					</div>

					<div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
						<DialogClose asChild>
							<Button type="button" variant="secondary" disabled={isPending}>
								{cancelLabel}
							</Button>
						</DialogClose>
						<HoldToConfirm
							key={String(open)}
							tone="danger"
							duration={duration}
							label={isPending && busyLabel ? busyLabel : holdLabel}
							confirmedLabel={confirmedLabel}
							disabled={isPending}
							onConfirm={onConfirm}
						/>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
