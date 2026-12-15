import { Trash2 } from "lucide-react";
import { Button, CopyButton } from "@/components/ui";
import { formatTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { RoomJoinCode } from "@/types/domain";

export interface RoomJoinCodeListProps {
	codes: readonly RoomJoinCode[];
	onRevoke?: (codeId: string) => void;
}

export function RoomJoinCodeList({ codes, onRevoke }: RoomJoinCodeListProps) {
	return (
		<ul className="space-y-2">
			{codes.map((grant) => (
				<li
					key={grant.id}
					className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 p-3"
				>
					<div className="min-w-0">
						<p className="text-base font-semibold tracking-widest text-foreground">
							{grant.code}
						</p>
						<p className="text-[13px] text-muted-foreground">
							{grant.expiresAt
								? `${formatTime(grant.expiresAt)} kadar geçerli`
								: "Süresiz"}
						</p>
					</div>
					<div className="flex items-center gap-1.5">
						<CopyButton value={grant.code} label="Kopyala" variant="outline" />
						{onRevoke && grant.id !== "initial" ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								aria-label="Kodu iptal et"
								title="Kodu iptal et"
								onClick={() => onRevoke(grant.id)}
							>
								<Trash2 className="h-4 w-4" />
							</Button>
						) : null}
					</div>
				</li>
			))}
		</ul>
	);
}

export interface RoomJoinCodeBarProps {
	code: string;
	className?: string;
}

export function RoomJoinCodeBar({ code, className }: RoomJoinCodeBarProps) {
	return (
		<div
			className={cn(
				"flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/70 px-2.5 py-2 text-sm",
				className,
			)}
		>
			<span className="text-muted-foreground">Katılım Kodu</span>
			<div className="flex items-center gap-1.5">
				<span className="font-semibold tracking-wider text-foreground tabular-nums">
					{code}
				</span>
				<CopyButton
					value={code}
					label="Katılım kodunu kopyala"
					iconOnly
					variant="plain"
				/>
			</div>
		</div>
	);
}
