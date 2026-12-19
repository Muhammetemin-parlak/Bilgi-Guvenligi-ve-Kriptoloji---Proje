import { CopyButton } from "@/components/ui";
import type { GcmParts } from "../model/packet-model";

export interface GcmFrameViewProps {
	nonceBase64: string | null;
	seq: number | null;
	aadJson: string | null;
	ciphertextBase64: string | null;
	tagBase64: string | null;
	gcmParts: GcmParts | null;
}

function Chip({
	label,
	value,
	copyable,
}: {
	label: string;
	value: string;
	copyable?: string;
}) {
	return (
		<div className="rounded-lg border border-border bg-surface-1/90 px-2 py-1.5">
			<div className="flex items-center gap-1 text-[12px] font-medium text-muted-foreground">
				<span>{label}</span>
				{copyable ? (
					<CopyButton
						value={copyable}
						label={`${label} kopyala`}
						iconOnly
						variant="plain"
						className="h-5 w-5 shrink-0"
					/>
				) : null}
			</div>
			<div className="mt-0.5 truncate font-mono text-[12px] text-foreground">
				{value}
			</div>
		</div>
	);
}

export function GcmFrameView({
	nonceBase64,
	seq,
	aadJson,
	ciphertextBase64,
	tagBase64,
	gcmParts,
}: GcmFrameViewProps) {
	if (!gcmParts) {
		return null;
	}
	return (
		<section className="space-y-2 rounded-xl border border-border bg-surface-2/60 p-3">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[13px] font-semibold text-foreground">
					AES-128-GCM (AEAD)
				</span>
				<span className="text-[13px] text-muted-foreground tabular-nums">
					{seq !== null ? `seq ${seq}` : "seq yok"}
				</span>
			</div>
			<div className="grid gap-1.5">
				<Chip
					label="Nonce (12 B)"
					value={nonceBase64 ?? "—"}
					copyable={nonceBase64 ?? undefined}
				/>
				<Chip
					label="AAD (Bağlam)"
					value={aadJson ?? "—"}
					copyable={aadJson ?? undefined}
				/>
				<Chip
					label={`Şifreli Metin (${gcmParts.ciphertextBytes} B)`}
					value={ciphertextBase64 ?? "—"}
				/>
				<Chip
					label={`Kimlik Etiketi (${gcmParts.tagBytes} B)`}
					value={tagBase64 ?? "—"}
					copyable={tagBase64 ?? undefined}
				/>
			</div>
		</section>
	);
}
