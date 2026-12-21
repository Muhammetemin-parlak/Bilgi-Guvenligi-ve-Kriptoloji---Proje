"use client";

import type { ReactNode } from "react";
import { HeroContent } from "./hero-content";
import type { HeroAction, HeroInstallCommand } from "./hero-content";

export { HeroContent };
export type { HeroAction, HeroInstallCommand };

export type HeroSectionVariant = "centered" | "split" | "minimal";

export interface HeroSectionProps {
	variant?: HeroSectionVariant;
	animateIn?: boolean;
	primaryAction?: HeroAction | null;
	secondaryAction?: HeroAction | null;
	title: string;
	description?: string;
	announcement?: HeroAction | null;
	install?: HeroInstallCommand[] | null;
	media?: ReactNode;
	meta?: string[];
	className?: string;
}

export function HeroSection({
	variant = "centered",
	animateIn = true,
	primaryAction,
	secondaryAction,
	title,
	description,
	announcement,
	install,
	media,
	meta,
	className,
}: HeroSectionProps) {
	return (
		<HeroContent
			layout={variant}
			title={title}
			description={description}
			announcement={announcement}
			primaryAction={primaryAction}
			secondaryAction={secondaryAction}
			install={install}
			media={media}
			meta={meta}
			animateIn={animateIn}
			className={className}
		/>
	);
}

export default HeroSection;
