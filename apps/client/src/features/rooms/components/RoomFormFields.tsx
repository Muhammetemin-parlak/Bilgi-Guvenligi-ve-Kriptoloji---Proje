import type { SecurityMode } from "@kripto/protocol";
import { Input, SegmentedControl, Switch, Textarea } from "@/components/ui";
import { SECURITY_MODE_OPTIONS } from "@/lib/crypto-labels";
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

export interface RoomFormFieldsProps {
	values: RoomFormValues;
	nameError?: string;
	onNameBlur?: () => void;
	onChange: <K extends keyof RoomFormValues>(
		field: K,
		value: RoomFormValues[K],
	) => void;
}

export function RoomFormFields({
	values,
	nameError,
	onNameBlur,
	onChange,
}: RoomFormFieldsProps) {
	const hasCustomBannerImage = Boolean(values.bannerImageUrl);

	return (
		<>
			<Input
				label="Oda Adı"
				placeholder="Örn. Kripto Analiz Odası"
				value={values.name}
				onBlur={onNameBlur}
				onChange={(event) => onChange("name", event.target.value)}
				error={nameError}
			/>

			<Textarea
				label="Oda Açıklaması"
				placeholder="İsteğe bağlı kısa bir açıklama"
				rows={2}
				maxLength={160}
				value={values.description}
				onChange={(event) => onChange("description", event.target.value)}
			/>

			<div className="space-y-2">
				<span className="block text-sm font-medium text-foreground">
					Güvenlik
				</span>
				<SegmentedControl
					label="Güvenlik"
					fullWidth
					value={values.mode}
					onValueChange={(next) => onChange("mode", next as SecurityMode)}
					options={SECURITY_MODE_OPTIONS.map(({ value, label }) => ({
						value,
						label,
					}))}
				/>
			</div>

			<div className={cn(hasCustomBannerImage && "opacity-50")}>
				<RoomBannerColorPicker
					value={values.banner}
					onChange={(next) => onChange("banner", next)}
				/>
			</div>

			<RoomBannerUpload
				value={values.bannerImageUrl}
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
