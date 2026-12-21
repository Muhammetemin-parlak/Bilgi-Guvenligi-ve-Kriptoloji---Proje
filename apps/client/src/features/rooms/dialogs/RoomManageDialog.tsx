import { useForm } from "@tanstack/react-form";
import { ShieldAlert } from "lucide-react";
import {
	Button,
	Dialog,
	DialogClose,
	DialogContent,
	ScrollArea,
} from "@/components/ui";
import { ROOM_SECURITY_POLICY_LABELS } from "@/lib/crypto-labels";
import type { RoomSummary, SystemMessageTone } from "@/types/domain";
import {
	RoomFormFields,
	type RoomFormValues,
	RoomNameInput,
} from "../components/RoomFormFields";
import { RoomInviteLinkBox } from "../components/RoomInviteLinkBox";
import { RoomJoinCodeList } from "../components/RoomJoinCodeList";
import {
	DEFAULT_TTL_MS,
	getDefaultBanner,
	roomNameSchema,
	ttlToValue,
	validateRoomNameField,
	valueToTtl,
} from "../lib/room-presets";
import {
	createRoomJoinCode,
	getActiveJoinCodes,
	revokeRoomJoinCode,
	setRoomLifetime,
	updateRoom,
} from "../store/room-store";

export interface RoomManageDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	room: RoomSummary;
	isFounder: boolean;
	onRequestDestroy: () => void;
	onSystemNotice?: (
		roomId: string,
		text: string,
		tone?: SystemMessageTone,
	) => void;
}

interface RoomManageFormProps {
	room: RoomSummary;
	onClose: () => void;
	onRequestDestroy: () => void;
	onSystemNotice?: (
		roomId: string,
		text: string,
		tone?: SystemMessageTone,
	) => void;
}

/** Remounted via `key` whenever the dialog opens or the room changes, so form state always starts fresh. */
function RoomManageForm({
	room,
	onClose,
	onRequestDestroy,
	onSystemNotice,
}: RoomManageFormProps) {
	const activeJoinCodes = getActiveJoinCodes(room);

	const form = useForm({
		defaultValues: {
			name: room.name,
			description: room.description ?? "",
			mode: room.mode,
			banner: room.banner ?? getDefaultBanner(room.mode),
			bannerImageUrl: room.bannerImageUrl ?? "",
			ttlValue: ttlToValue(room.ttlMs),
			isPrivate: room.visibility === "private",
		} as RoomFormValues,
		onSubmit: ({ value }) => {
			const trimmedName = roomNameSchema.parse(value.name);
			const ttlMs = valueToTtl(value.ttlValue);
			const ttlChanged = ttlMs !== (room.ttlMs ?? DEFAULT_TTL_MS);
			const modeChanged = value.mode !== room.mode;
			const nameChanged = trimmedName !== room.name;

			updateRoom(room.id, {
				name: trimmedName,
				description: value.description,
				mode: value.mode,
				banner: value.banner,
				bannerImageUrl: value.bannerImageUrl || null,
				ttlMs,
				visibility: value.isPrivate ? "private" : "public",
			});

			if (ttlChanged) {
				setRoomLifetime(room.id, ttlMs);
			}
			if (modeChanged) {
				onSystemNotice?.(
					room.id,
					`Oda güvenlik politikası ${ROOM_SECURITY_POLICY_LABELS[value.mode]} olarak değiştirildi.`,
					value.mode === "SECURE" ? "success" : "warning",
				);
			}
			if (nameChanged) {
				onSystemNotice?.(
					room.id,
					`Oda adı “${trimmedName}” olarak güncellendi.`,
					"info",
				);
			}

			onClose();
		},
	});

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				void form.handleSubmit();
			}}
		>
			<ScrollArea
				className="-mx-1"
				viewportClassName="space-y-4 px-1 py-0.5 pr-3 outline-none"
				maxHeight="calc(100dvh - 17rem)"
				fade={16}
				label="Oda ayarları"
			>
				<form.Field
					name="name"
					validators={{ onSubmit: validateRoomNameField }}
				>
					{(field) => {
						const nameError =
							field.state.meta.errors.length > 0
								? String(field.state.meta.errors[0])
								: undefined;
						return (
							<RoomNameInput
								value={field.state.value}
								error={nameError}
								onBlur={field.handleBlur}
								onChange={field.handleChange}
							/>
						);
					}}
				</form.Field>

				<form.Subscribe selector={(state) => state.values}>
					{(values) => (
						<form.Subscribe selector={(state) => state.isSubmitting}>
							{(isSubmitting) => (
								<RoomFormFields
									values={values}
									disabled={isSubmitting}
									onChange={(field, value) =>
										form.setFieldValue(field, value as never)
									}
								/>
							)}
						</form.Subscribe>
					)}
				</form.Subscribe>

				{room.visibility === "private" ? (
					<div className="space-y-2">
						<div className="flex items-center justify-between gap-2">
							<span className="block text-sm font-medium text-foreground">
								Katılım Kodları
							</span>
							<Button
								type="button"
								variant="secondary"
								size="sm"
								onClick={() => createRoomJoinCode(room.id, 15 * 60_000)}
							>
								Yeni Kod Üret
							</Button>
						</div>
						<RoomJoinCodeList
							codes={activeJoinCodes}
							onRevoke={(codeId) => revokeRoomJoinCode(room.id, codeId)}
						/>
					</div>
				) : null}

				<div className="space-y-2.5 rounded-xl border border-destructive/40 bg-destructive/5 p-3.5">
					<div className="space-y-0.5">
						<span className="block text-sm font-medium text-destructive">
							Tehlikeli Bölge
						</span>
						<p className="text-sm text-muted-foreground">
							Bu odayı ve tüm oturum verilerini kalıcı olarak sonlandırın.
						</p>
					</div>
					<Button
						type="button"
						variant="danger"
						size="sm"
						onClick={onRequestDestroy}
						className="w-full"
					>
						<ShieldAlert className="h-4 w-4" />
						Odayı Kalıcı Olarak Sonlandır
					</Button>
				</div>
			</ScrollArea>

			<form.Subscribe selector={(state) => state.isSubmitting}>
				{(isSubmitting) => (
					<div className="mt-4 flex items-center justify-end gap-2.5 border-t border-border pt-4">
						<Button
							type="button"
							variant="secondary"
							disabled={isSubmitting}
							onClick={onClose}
						>
							İptal
						</Button>
						<Button type="submit" variant="primary" loading={isSubmitting}>
							Kaydet
						</Button>
					</div>
				)}
			</form.Subscribe>
		</form>
	);
}

export function RoomManageDialog({
	open,
	onOpenChange,
	room,
	isFounder,
	onRequestDestroy,
	onSystemNotice,
}: RoomManageDialogProps) {
	if (!isFounder) {
		return (
			<Dialog open={open} onOpenChange={onOpenChange}>
				<DialogContent
					title={`${room.name} — Oda Ayarları`}
					description="Oda ayarlarını yalnızca oda kurucusu değiştirebilir."
				>
					<div className="space-y-4">
						<RoomInviteLinkBox room={room} showCodes={false} />
						<p className="rounded-xl border border-border bg-surface-2/60 p-3.5 text-sm text-muted-foreground">
							Oda ayarları ve katılım kodu yönetimi oda kurucusu tarafından
							yapılır.
						</p>
						<div className="flex items-center justify-end pt-2">
							<DialogClose asChild>
								<Button type="button" variant="primary" size="sm">
									Tamam
								</Button>
							</DialogClose>
						</div>
					</div>
				</DialogContent>
			</Dialog>
		);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				title={`${room.name} — Oda Ayarları`}
				description="Oda bilgilerini, güvenlik politikasını ve katılım kodlarını yönetin."
			>
				<RoomManageForm
					key={`${room.id}-${open}`}
					room={room}
					onClose={() => onOpenChange(false)}
					onRequestDestroy={onRequestDestroy}
					onSystemNotice={onSystemNotice}
				/>
			</DialogContent>
		</Dialog>
	);
}
