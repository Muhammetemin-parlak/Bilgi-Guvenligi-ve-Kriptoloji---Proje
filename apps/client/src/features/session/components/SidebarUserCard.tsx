import type { KeyExchangeMethod } from "@kripto/protocol";
import { useSelector } from "@tanstack/react-store";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Avatar, Button } from "@/components/ui";
import { resolveRelayAssetUrl } from "@/lib/ws-config";
import { sessionStore } from "../store/session-store";

export interface SidebarUserCardProps {
	displayName: string;
	avatarUrl?: string;
	method: KeyExchangeMethod;
	onOpenProfile: () => void;
	onOpenSecurityCenter: () => void;
}

export function SidebarUserCard({
	displayName,
	avatarUrl,
	method,
	onOpenProfile,
	onOpenSecurityCenter,
}: SidebarUserCardProps) {
	const mode = useSelector(sessionStore, (state) => state.mode);
	const isSecure = mode === "SECURE";

	return (
		<footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-3">
			<div className="pointer-events-auto flex min-h-14 items-center justify-between gap-2 rounded-2xl border border-border/80 bg-surface-3/55 p-1.5 pl-2 shadow-xl backdrop-blur-xl">
				<button
					type="button"
					onClick={onOpenProfile}
					aria-label="Profili düzenle"
					title="Profili düzenle"
					className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-1 py-1 text-left transition-colors hover:bg-surface-4/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
				>
					<Avatar
						name={displayName}
						src={resolveRelayAssetUrl(avatarUrl)}
						size="md"
					/>
					<div className="min-w-0">
						<p className="truncate text-sm font-semibold text-foreground">
							{displayName}
						</p>
						<p className="truncate text-[13px] text-muted-foreground">
							{method}
						</p>
					</div>
				</button>

				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={onOpenSecurityCenter}
					title="Güvenlik Merkezi"
					aria-label="Güvenlik Merkezi"
					className="size-9 shrink-0 rounded-xl p-0"
				>
					{isSecure ? (
						<ShieldCheck className="h-4 w-4 text-success" />
					) : (
						<ShieldAlert className="h-4 w-4 text-warning" />
					)}
				</Button>
			</div>
		</footer>
	);
}
