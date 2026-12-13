import { Store } from "@tanstack/react-store";

export interface TimelineAnchor {
	entryId: string;
	offset: number;
}

export interface ChatRoomUiState {
	timelineAnchor: TimelineAnchor | null;
	isFollowing: boolean;
	unreadCount: number;
	lastTimelineEntryId: string | null;
	draft: string;
	attachedFiles: File[];
}

interface ChatUiState {
	rooms: Record<string, ChatRoomUiState>;
}

const EMPTY_ROOM_STATE: ChatRoomUiState = {
	timelineAnchor: null,
	isFollowing: true,
	unreadCount: 0,
	lastTimelineEntryId: null,
	draft: "",
	attachedFiles: [],
};

export const chatUiStore = new Store<ChatUiState>({ rooms: {} });

export function updateChatRoomUi(
	roomId: string,
	updater: (state: ChatRoomUiState) => ChatRoomUiState,
): void {
	chatUiStore.setState((state) => ({
		...state,
		rooms: {
			...state.rooms,
			[roomId]: updater(state.rooms[roomId] ?? EMPTY_ROOM_STATE),
		},
	}));
}

export function clearChatRoomUi(roomId: string): void {
	chatUiStore.setState((state) => {
		if (!(roomId in state.rooms)) {
			return state;
		}
		const nextRooms = { ...state.rooms };
		delete nextRooms[roomId];
		return {
			...state,
			rooms: nextRooms,
		};
	});
}
