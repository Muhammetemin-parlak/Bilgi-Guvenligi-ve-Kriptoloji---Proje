import type { SecurityMode } from "@kripto/protocol";
import { Input, SegmentedControl, Switch, Textarea } from "@/components/ui";
import {
	ROOM_SECURITY_POLICY_DESCRIPTIONS,
	ROOM_SECURITY_POLICY_OPTIONS,
} from "@/lib/crypto-labels";
import { cn } from "@/lib/utils";
import type { RoomBannerPreset } from "@/types/domain";
import { TTL_OPTIONS } from "../lib/room-presets";
import { RoomBannerColorPicker } from "./RoomBannerColorPicker";
import { RoomBannerUpload } from "./RoomBannerUpload";

export interface RoomFormValues {
	name: string;
	description: string;
	mode: SecurityMode;
	banner: RoomBannerPreset;
	bannerImageUrl: string;
	ttlValue: string;
	isPrivate: boolean;
}

export interface RoomNameInputProps {
	value: string;
	error?: string;
	disabled?: boolean;
	onBlur: () => void;
	onChange: (value: string) => void;
}

export function RoomNameInput({
	value,
	error,
	disabled = false,
	onBlur,
	onChange,
}: RoomNameInputProps) {
	return (
		<Input
			label="Oda Adı"
			placeholder="Örn. Kripto Analiz Odası"
			value={value}
			disabled={disabled}
			onBlur={onBlur}
			onChange={(event) => onChange(event.target.value)}
			error={error}
		/>
	);
}

export interface RoomFormFieldsProps {
	values: RoomFormValues;
	disabled?: boolean;
	onChange: <K extends keyof RoomFormValues>(
		field: K,
		value: RoomFormValues[K],
	) => void;
}

export function RoomFormFields({
	values,
	disabled = false,
	onChange,
}: RoomFormFieldsProps) {
	const hasCustomBannerImage = Boolean(values.bannerImageUrl);

	return (
		<>
			<Textarea
				label="Oda Açıklaması"
				placeholder="İsteğe bağlı kısa bir açıklama"
				rows={2}
				maxLength={160}
				disabled={disabled}
				value={values.description}
				onChange={(event) => onChange("description", event.target.value)}
			/>

			<div className="space-y-2">
				<span className="block text-sm font-medium text-foreground">
					Güvenlik Politikası
				</span>
				<SegmentedControl
					label="Güvenlik Politikası"
					fullWidth
					value={values.mode}
					onValueChange={(next) => onChange("mode", next as SecurityMode)}
					options={[...ROOM_SECURITY_POLICY_OPTIONS]}
				/>
				<p className="text-[13px] text-muted-foreground">
					{ROOM_SECURITY_POLICY_DESCRIPTIONS[values.mode]}
				</p>
			</div>

			<div className={cn(hasCustomBannerImage && "opacity-50")}>
				<RoomBannerColorPicker
					value={values.banner}
					onChange={(next) => onChange("banner", next)}
				/>
			</div>

			<RoomBannerUpload
				value={values.bannerImageUrl}
				disabled={disabled}
				onChange={(url) => onChange("bannerImageUrl", url)}
			/>

			<div className="space-y-2">
				<span className="block text-sm font-medium text-foreground">
					Yaşam Süresi
				</span>
				<SegmentedControl
					label="Yaşam Süresi"
					fullWidth
					value={values.ttlValue}
					onValueChange={(next) => onChange("ttlValue", next)}
					options={[...TTL_OPTIONS]}
				/>
			</div>

			<div className="rounded-xl border border-border bg-surface-2/60 p-3.5">
				<Switch
					label="Özel Oda - Liste dışı"
					checked={values.isPrivate}
					onCheckedChange={(checked) => onChange("isPrivate", checked)}
				/>
				<p className="mt-2 text-sm text-muted-foreground">
					Oda lobide listelenmez; yalnızca katılım kodu veya davet bağlantısıyla
					erişilebilir.
				</p>
			</div>
		</>
	);
}
