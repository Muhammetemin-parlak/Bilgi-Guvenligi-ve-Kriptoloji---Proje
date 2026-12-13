import { Check, Copy } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

export interface ActionMenuProps {
	menuRef?: Ref<HTMLDivElement>;
	ariaLabel: string;
	className?: string;
	children: ReactNode;
}

export function ActionMenu({
	menuRef,
	ariaLabel,
	className,
	children,
}: ActionMenuProps) {
	return (
		<div
			ref={menuRef}
			role="menu"
			aria-label={ariaLabel}
			className={cn(
				"space-y-0.5 rounded-xl border border-border bg-surface-3 p-1.5 shadow-xl",
				className,
			)}
		>
			{children}
		</div>
	);
}

export interface ActionMenuItemProps {
	icon?: ReactNode;
	label: string;
	tone?: "default" | "destructive";
	disabled?: boolean;
	onClick?: () => void;
	className?: string;
}

export function ActionMenuItem({
	icon,
	label,
	tone = "default",
	disabled = false,
	onClick,
	className,
}: ActionMenuItemProps) {
	return (
		<button
			type="button"
			role="menuitem"
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
				disabled
					? "cursor-not-allowed text-muted-foreground opacity-60"
					: tone === "destructive"
						? "text-destructive hover:bg-destructive/15"
						: "text-foreground hover:bg-surface-4",
				className,
			)}
		>
			{icon}
			<span>{label}</span>
		</button>
	);
}

export interface ActionMenuCopyItemProps {
	copied: boolean;
	label: string;
	copiedLabel?: string;
	onClick: () => void;
}

export function ActionMenuCopyItem({
	copied,
	label,
	copiedLabel = "Kopyalandı",
	onClick,
}: ActionMenuCopyItemProps) {
	return (
		<ActionMenuItem
			onClick={onClick}
			icon={
				copied ? (
					<Check className="h-4 w-4 text-success" />
				) : (
					<Copy className="h-4 w-4 text-muted-foreground" />
				)
			}
			label={copied ? copiedLabel : label}
		/>
	);
}

export function ActionMenuDivider() {
	return <div className="my-1 border-t border-border" />;
}
