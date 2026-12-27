import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { setCreateRoomOpen, workspaceUiStore } from "@/app/workspace-ui-store";
import { Button, Dialog, DialogContent, ScrollArea } from "@/components/ui";
import {
	RoomFormFields,
	type RoomFormValues,
	RoomNameInput,
} from "../components/RoomFormFields";
import {
	DEFAULT_TTL_MS,
	getDefaultBanner,
	ttlToValue,
	validateRoomNameField,
	valueToTtl,
} from "../lib/room-presets";
import { createRoomWithRelay, setRoomLifetime } from "../store/room-store";

export function CreateRoomDialog() {
	const open = useSelector(workspaceUiStore, (state) => state.isCreateRoomOpen);
	const navigate = useNavigate();
	const [submitError, setSubmitError] = useState<string | null>(null);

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
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			const ttlMs = valueToTtl(value.ttlValue);
			const result = await createRoomWithRelay({
				name: value.name,
				description: value.description,
				banner: value.banner,
				bannerImageUrl: value.bannerImageUrl || undefined,
				visibility: value.isPrivate ? "private" : "public",
				mode: value.mode,
				ttlMs,
			});
			if (!result.ok) {
				setSubmitError(result.error);
				return;
			}
			setRoomLifetime(result.room.id, ttlMs);
			setCreateRoomOpen(false);
			form.reset();
			await navigate({
				to: "/rooms/$roomId",
				params: { roomId: result.room.id },
			});
		},
	});

	function handleOpenChange(nextOpen: boolean) {
		setSubmitError(null);
		setCreateRoomOpen(nextOpen);
		if (!nextOpen) {
			form.reset();
		}
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				title="Yeni Oda Oluştur"
				description="Oda bilgilerini ve güvenlik politikasını belirleyin."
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
					</ScrollArea>

					{submitError ? (
						<p
							role="alert"
							className="mt-3 text-sm font-medium text-destructive"
						>
							{submitError}
						</p>
					) : null}

					<form.Subscribe selector={(state) => state.isSubmitting}>
						{(isSubmitting) => (
							<div className="mt-4 flex items-center justify-end gap-2.5 border-t border-border pt-4">
								<Button
									type="button"
									variant="secondary"
									disabled={isSubmitting}
									onClick={() => handleOpenChange(false)}
								>
									İptal
								</Button>
								<Button type="submit" loading={isSubmitting}>
									Odayı Oluştur
								</Button>
							</div>
						)}
					</form.Subscribe>
				</form>
			</DialogContent>
		</Dialog>
	);
}
