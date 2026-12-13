import { AlertTriangle } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button } from "@/components/ui";
import {
	type InspectorPacket,
	simulateCiphertextTamper,
} from "../model/packet-model";

export interface TamperSimulatorCardProps {
	packet: InspectorPacket;
}

export function TamperSimulatorCard({ packet }: TamperSimulatorCardProps) {
	const [tamperedPacketId, setTamperedPacketId] = useState<string | null>(null);

	const isTampered = tamperedPacketId === packet.id;
	const tamperResult = useMemo(
		() => (isTampered ? simulateCiphertextTamper(packet) : null),
		[isTampered, packet],
	);

	return (
		<section className="space-y-2.5 rounded-xl border border-border bg-surface-2/60 p-3">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[13px] font-semibold text-foreground">
					Bütünlük Testi
				</span>
				<Button
					type="button"
					variant={isTampered ? "secondary" : "warning"}
					size="sm"
					onClick={() =>
						setTamperedPacketId((current) =>
							current === packet.id ? null : packet.id,
						)
					}
					className="h-8 px-2.5 text-[13px]"
				>
					{isTampered ? "Orijinale Dön" : "1 Bit Değiştir"}
				</Button>
			</div>

			{isTampered && tamperResult ? (
				<div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<Badge
							size="md"
							tone="danger"
							icon={<AlertTriangle className="h-3.5 w-3.5" />}
						>
							{tamperResult.errorCode}
						</Badge>
						<span className="text-[13px] font-medium text-foreground tabular-nums">
							Blok #{tamperResult.affectedBlockIndex + 1} ·{" "}
							{tamperResult.originalByteHex} → {tamperResult.tamperedByteHex}
						</span>
					</div>
					<p className="text-[13px] leading-snug text-foreground">
						{tamperResult.explanation}
					</p>
				</div>
			) : (
				<p className="text-[13px] text-muted-foreground">
					Şifreli metinde tek bitlik bir değişimin CBC çözme ve PKCS#7 dolgu
					doğrulamasını nasıl bozduğunu deneyin.
				</p>
			)}
		</section>
	);
}
