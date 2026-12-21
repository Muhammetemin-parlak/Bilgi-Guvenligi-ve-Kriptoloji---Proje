import type { SecurityMode } from "@kripto/protocol";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui";
import { ROOM_SECURITY_POLICY_LABELS } from "@/lib/crypto-labels";

export interface SecurityModeBadgeProps {
	mode: SecurityMode;
	size?: "sm" | "md";
	outline?: boolean;
	pill?: boolean;
	className?: string;
}

export function SecurityModeBadge({
	mode,
	size,
	outline,
	pill,
	className,
}: SecurityModeBadgeProps) {
	const isSecure = mode === "SECURE";
	return (
		<Badge
			size={size}
			tone={isSecure ? "success" : "warning"}
			outline={outline}
			pill={pill}
			className={className}
			icon={
				isSecure ? (
					<ShieldCheck className="h-3.5 w-3.5" />
				) : (
					<ShieldAlert className="h-3.5 w-3.5" />
				)
			}
		>
			{ROOM_SECURITY_POLICY_LABELS[mode]}
		</Badge>
	);
}
