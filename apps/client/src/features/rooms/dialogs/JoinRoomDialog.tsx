import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { z } from "zod";
import { setJoinByCodeOpen, workspaceUiStore } from "@/app/workspace-ui-store";
import { Button, Dialog, DialogContent, Input } from "@/components/ui";
import { joinRoomByCodeWithRelay } from "../store/room-store";

const joinCodeSchema = z
	.string()
	.trim()
	.regex(/^\d{6}$/, "Katılım kodu 6 haneli bir sayı olmalıdır.");

export function JoinRoomDialog() {
	const open = useSelector(workspaceUiStore, (state) => state.isJoinByCodeOpen);
	const navigate = useNavigate();
	const [submitError, setSubmitError] = useState<string | null>(null);

	const form = useForm({
		defaultValues: {
			joinCode: "",
		},
		onSubmit: async ({ value }) => {
			setSubmitError(null);

			const result = await joinRoomByCodeWithRelay(value.joinCode);
			if (!result.ok) {
				setSubmitError(result.error);
				return;
			}
			closeDialog();
			await navigate({
				to: "/rooms/$roomId",
				params: { roomId: result.roomId },
			});
		},
	});

	function closeDialog() {
		setSubmitError(null);
		setJoinByCodeOpen(false);
		form.reset();
	}

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			closeDialog();
		}
	}

	const title = "Katılım Kodu ile Gir";
	const description =
		"Size paylaşılan 6 haneli katılım kodunu girerek özel odaya bağlanın.";

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent title={title} description={description}>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						event.stopPropagation();
						void form.handleSubmit();
					}}
					className="space-y-5"
				>
					<form.Subscribe selector={(state) => state.isSubmitting}>
						{(isSubmitting) => (
							<>
								<form.Field
									name="joinCode"
									validators={{
										onSubmit: ({ value }) => {
											const result = joinCodeSchema.safeParse(value);
											return result.success
												? undefined
												: result.error.issues[0]?.message;
										},
									}}
								>
									{(field) => {
										const fieldError =
											field.state.meta.errors.length > 0
												? String(field.state.meta.errors[0])
												: undefined;

										return (
											<Input
												label="Katılım Kodu"
												placeholder="Örn. 482910"
												inputMode="numeric"
												maxLength={6}
												description="Oda kurucusunun paylaştığı 6 haneli kodu girin."
												disabled={isSubmitting}
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={(event) => {
													setSubmitError(null);
													field.handleChange(event.target.value);
												}}
												error={submitError ?? fieldError}
											/>
										);
									}}
								</form.Field>

								<div className="flex items-center justify-end gap-2.5 pt-2">
									<Button
										type="button"
										variant="secondary"
										disabled={isSubmitting}
										onClick={closeDialog}
									>
										İptal
									</Button>
									<Button type="submit" loading={isSubmitting}>
										Odaya Katıl
									</Button>
								</div>
							</>
						)}
					</form.Subscribe>
				</form>
			</DialogContent>
		</Dialog>
	);
}
