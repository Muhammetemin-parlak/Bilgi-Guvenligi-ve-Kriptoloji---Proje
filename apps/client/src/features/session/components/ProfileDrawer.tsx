import { useSelector } from "@tanstack/react-store";
import { type SubmitEvent, useState } from "react";
import { setProfileOpen, workspaceUiStore } from "@/app/workspace-ui-store";
import { Button, Drawer, DrawerContent, Input } from "@/components/ui";
import {
	sessionStore,
	setAvatarUrl,
	setDisplayName,
} from "../store/session-store";
import { AvatarUploadDropzone } from "./AvatarUploadDropzone";

/** Profile editing lives apart from security settings, so each drawer owns one concern. */
export function ProfileDrawer() {
	const open = useSelector(workspaceUiStore, (state) => state.isProfileOpen);
	const displayName = useSelector(sessionStore, (state) => state.displayName);
	const avatarUrl = useSelector(sessionStore, (state) => state.avatarUrl);

	// `null` means "follow the stored value"; a string is an unsaved draft.
	const [nameDraft, setNameDraft] = useState<string | null>(null);
	const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
	const nameValue = nameDraft ?? displayName;
	const avatarValue = avatarDraft ?? avatarUrl;

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			setNameDraft(null);
			setAvatarDraft(null);
		}
		setProfileOpen(nextOpen);
	}

	function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setDisplayName(nameValue);
		setAvatarUrl(avatarValue);
		setNameDraft(null);
		setAvatarDraft(null);
		setProfileOpen(false);
	}

	return (
		<Drawer open={open} onOpenChange={handleOpenChange}>
			<DrawerContent
				side="right"
				title="Profil"
				description="Görünen adınızı ve profil görselinizi güncelleyin."
			>
				<form className="space-y-5" onSubmit={handleSubmit}>
					<AvatarUploadDropzone
						value={avatarValue}
						displayName={nameValue.trim() || displayName}
						onChange={setAvatarDraft}
					/>

					<Input
						label="Kullanıcı Adı"
						value={nameValue}
						onChange={(event) => setNameDraft(event.target.value)}
						placeholder="Örn. Yiğit"
						autoComplete="nickname"
					/>

					<div className="flex justify-end gap-2">
						<Button
							type="button"
							variant="ghost"
							onClick={() => handleOpenChange(false)}
						>
							Vazgeç
						</Button>
						<Button type="submit" variant="primary">
							Kaydet
						</Button>
					</div>
				</form>
			</DrawerContent>
		</Drawer>
	);
}
