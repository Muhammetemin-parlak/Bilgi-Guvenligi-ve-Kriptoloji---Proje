import { CopyButton } from "@/components/ui";
import { bytesToBase64, tryBase64ToBytes } from "@/lib/encoding";
import { formatFileSize } from "@/lib/formatters";
import { type GcmParts, splitGcmPayload } from "../model/packet-model";

export interface GcmFrameViewProps {
	nonceBase64: string | null;
	seq: number | null;
	aadJson: string | null;
	ciphertextBase64: string | null;
	tagBase64: string | null;
	gcmParts: GcmParts | null;
}

function shrinkMiddle(value: string, maxLength = 72): string {
	if (value.length <= maxLength) {
		return value;
	}
	return `${value.slice(0, 40)}…${value.slice(-24)}`;
}

/** Extracts the ciphertext-only Base64 when given a combined `CT || tag` payload. */
function resolveCiphertextOnlyBase64(
	ciphertextBase64: string | null,
	gcmParts: GcmParts,
): string | null {
	if (!ciphertextBase64) {
		return null;
	}
	const decoded = tryBase64ToBytes(ciphertextBase64);
	if (
		decoded &&
		decoded.byteLength === gcmParts.ciphertextBytes + gcmParts.tagBytes
	) {
		const split = splitGcmPayload(decoded);
		if (split) {
			return bytesToBase64(split.ciphertext);
		}
	}
	return ciphertextBase64;
}

function FieldRow({
	label,
	value,
	copyable,
}: {
	label: string;
	value: string;
	copyable?: string;
}) {
	return (
		<div className="min-w-0 px-3 py-2">
			<div className="flex items-center justify-between gap-2">
				<dt className="text-[13px] text-muted-foreground">{label}</dt>
				{copyable ? (
					<CopyButton
						value={copyable}
						label={`${label} kopyala`}
						iconOnly
						variant="plain"
						className="h-6 w-6 shrink-0"
					/>
				) : null}
			</div>
			<dd className="mt-0.5 break-all text-[13px] leading-snug text-foreground">
				{value}
			</dd>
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
	const ciphertextOnlyBase64 = resolveCiphertextOnlyBase64(
		ciphertextBase64,
		gcmParts,
	);
	return (
		<section className="space-y-1.5">
			<div className="flex items-center justify-between gap-2">
				<h3 className="text-[13px] font-semibold text-foreground">
					Şifreleme Alanları
				</h3>
				{seq !== null ? (
					<span className="text-[13px] text-muted-foreground tabular-nums">
						seq {seq}
					</span>
				) : null}
			</div>
			<dl className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-surface-2/60">
				<FieldRow
					label="Nonce (12 B)"
					value={nonceBase64 ?? "—"}
					copyable={nonceBase64 ?? undefined}
				/>
				<FieldRow
					label="AAD (Bağlam)"
					value={aadJson ?? "—"}
					copyable={aadJson ?? undefined}
				/>
				<FieldRow
					label={`Şifreli Metin (${formatFileSize(gcmParts.ciphertextBytes)})`}
					value={
						ciphertextOnlyBase64 ? shrinkMiddle(ciphertextOnlyBase64) : "—"
					}
					copyable={ciphertextOnlyBase64 ?? undefined}
				/>
				<FieldRow
					label={`Kimlik Etiketi (${formatFileSize(gcmParts.tagBytes)})`}
					value={tagBase64 ?? "—"}
					copyable={tagBase64 ?? undefined}
				/>
			</dl>
		</section>
	);
}
