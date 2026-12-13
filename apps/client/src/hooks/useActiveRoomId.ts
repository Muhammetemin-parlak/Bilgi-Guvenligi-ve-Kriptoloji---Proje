import { useParams } from "@tanstack/react-router";

/** Returns the active room id from the current route, if any. */
export function useActiveRoomId(): string | undefined {
	const params = useParams({ strict: false }) as { roomId?: unknown };
	return typeof params.roomId === "string" && params.roomId.length > 0
		? params.roomId
		: undefined;
}
