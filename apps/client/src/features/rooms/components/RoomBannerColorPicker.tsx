import { useId } from "react";
import { cn } from "@/lib/utils";
import type { RoomBannerPreset } from "@/types/domain";
import { BANNER_OPTIONS } from "../lib/room-presets";

export interface RoomBannerColorPickerProps {
	value: RoomBannerPreset;
	onChange: (value: RoomBannerPreset) => void;
}

export function RoomBannerColorPicker({
	value,
	onChange,
}: RoomBannerColorPickerProps) {
	const groupName = useId();

	return (
		<fieldset className="space-y-2">
			<legend className="block text-sm font-medium text-foreground">
				Afiş Rengi
			</legend>
			<div className="flex h-10 items-center gap-2">
				{BANNER_OPTIONS.map((option) => {
					const isSelected = value === option.value;
					return (
						<label
							key={option.value}
							title={option.label}
							className={cn(
								"relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-transform focus-within:ring-2 focus-within:ring-ring",
								isSelected
									? "scale-110 border-foreground ring-2 ring-ring"
									: "border-border opacity-75 hover:opacity-100",
							)}
						>
							<input
								type="radio"
								name={groupName}
								value={option.value}
								checked={isSelected}
								onChange={() => onChange(option.value)}
								aria-label={option.label}
								className="sr-only"
							/>
							<span
								className={cn("h-5 w-5 rounded-full", option.swatchClass)}
							/>
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
