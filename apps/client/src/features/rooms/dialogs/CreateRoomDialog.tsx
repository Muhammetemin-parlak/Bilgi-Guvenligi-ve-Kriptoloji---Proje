import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { setCreateRoomOpen, workspaceUiStore } from "@/app/workspace-ui-store";
import { Button, Dialog, DialogContent, ScrollArea } from "@/components/ui";
import {
	RoomFormFields,
	type RoomFormValues,
} from "../components/RoomFormFields";
import {
	DEFAULT_TTL_MS,
	getDefaultBanner,
	ttlToValue,
	validateRoomFormOnSubmit,
	valueToTtl,
} from "../lib/room-presets";
import { createRoom, setRoomLifetime } from "../store/room-store";

export function CreateRoomDialog() {
	const open = useSelector(workspaceUiStore, (state) => state.isCreateRoomOpen);
	const navigate = useNavigate();

	const form = useForm({
		defaultValues: {
			name: "",
			description: "",
			banner: getDefaultBanner("SECURE"),
			bannerImageUrl: "",
			mode: "SECURE",
			ttlValue: ttlToValue(DEFAULT_TTL_MS),
			isPrivate: false,
		} as RoomFormValues,
		validators: {
			onSubmit: validateRoomFormOnSubmit,
		},
		onSubmit: async ({ value }) => {
			const ttlMs = valueToTtl(value.ttlValue);
			const created = createRoom({
				name: value.name,
				description: value.description,
				banner: value.banner,
				bannerImageUrl: value.bannerImageUrl || undefined,
				visibility: value.isPrivate ? "private" : "public",
				mode: value.mode,
				ttlMs,
			});
			setRoomLifetime(created.id, ttlMs);
			setCreateRoomOpen(false);
			form.reset();
			await navigate({
				to: "/rooms/$roomId",
				params: { roomId: created.id },
			});
		},
	});

	function handleOpenChange(nextOpen: boolean) {
		setCreateRoomOpen(nextOpen);
		if (!nextOpen) {
			form.reset();
		}
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				title="Yeni Oda Oluştur"
				description="Oda bilgilerini ve güvenlik modunu belirleyin."
			>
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
						label="Oda oluşturma formu"
					>
						<form.Subscribe
							selector={(state) => ({
								values: state.values,
								nameError: state.fieldMeta.name?.errors[0],
							})}
						>
							{({ values, nameError }) => (
								<RoomFormFields
									values={values}
									nameError={nameError ? String(nameError) : undefined}
									onChange={(field, value) =>
										form.setFieldValue(field, value as never)
									}
								/>
							)}
						</form.Subscribe>
					</ScrollArea>

					<div className="mt-4 flex items-center justify-end gap-2.5 border-t border-border pt-4">
						<Button
							type="button"
							variant="secondary"
							onClick={() => handleOpenChange(false)}
						>
							İptal
						</Button>
						<Button type="submit">Odayı Oluştur</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}
