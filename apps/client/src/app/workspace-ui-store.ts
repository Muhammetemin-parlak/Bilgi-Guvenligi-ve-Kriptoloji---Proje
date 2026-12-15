import { Store } from "@tanstack/react-store";

export type RightPanelMode = "members" | "inspector" | null;

export interface WorkspaceUiState {
	isRoomsPanelOpen: boolean;
	rightPanel: RightPanelMode;
	isSearchPanelOpen: boolean;
	isCreateRoomOpen: boolean;
	isJoinByCodeOpen: boolean;
	joinDialogRoomId: string | null;
	roomFilterQuery: string;
	isSecurityCenterOpen: boolean;
	isProfileOpen: boolean;
}

export const workspaceUiStore = new Store<WorkspaceUiState>({
	isRoomsPanelOpen: true,
	rightPanel: null,
	isSearchPanelOpen: false,
	isCreateRoomOpen: false,
	isJoinByCodeOpen: false,
	joinDialogRoomId: null,
	roomFilterQuery: "",
	isSecurityCenterOpen: false,
	isProfileOpen: false,
});

export function toggleRoomsPanel(open?: boolean): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		isRoomsPanelOpen: typeof open === "boolean" ? open : !prev.isRoomsPanelOpen,
	}));
}

export function setRightPanel(rightPanel: RightPanelMode): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		rightPanel,
		isSearchPanelOpen: rightPanel !== null ? false : prev.isSearchPanelOpen,
	}));
}

export function toggleRightPanel(target: "members" | "inspector"): void {
	workspaceUiStore.setState((prev) => {
		if (prev.isSearchPanelOpen) {
			return {
				...prev,
				isSearchPanelOpen: false,
				rightPanel: target,
			};
		}
		return {
			...prev,
			rightPanel: prev.rightPanel === target ? null : target,
		};
	});
}

export function setSearchPanelOpen(isSearchPanelOpen: boolean): void {
	workspaceUiStore.setState((prev) =>
		prev.isSearchPanelOpen === isSearchPanelOpen
			? prev
			: { ...prev, isSearchPanelOpen },
	);
}

export function setCreateRoomOpen(isCreateRoomOpen: boolean): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		isCreateRoomOpen,
	}));
}

export function setJoinByCodeOpen(isJoinByCodeOpen: boolean): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		isJoinByCodeOpen,
		joinDialogRoomId: isJoinByCodeOpen ? null : prev.joinDialogRoomId,
	}));
}

export function openJoinDialogForRoom(joinDialogRoomId: string | null): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		joinDialogRoomId,
		isJoinByCodeOpen: false,
	}));
}

export function setRoomFilterQuery(roomFilterQuery: string): void {
	workspaceUiStore.setState((prev) =>
		prev.roomFilterQuery === roomFilterQuery
			? prev
			: { ...prev, roomFilterQuery },
	);
}

export function setSecurityCenterOpen(isSecurityCenterOpen: boolean): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		isSecurityCenterOpen,
	}));
}

export function setProfileOpen(isProfileOpen: boolean): void {
	workspaceUiStore.setState((prev) => ({
		...prev,
		isProfileOpen,
	}));
}
