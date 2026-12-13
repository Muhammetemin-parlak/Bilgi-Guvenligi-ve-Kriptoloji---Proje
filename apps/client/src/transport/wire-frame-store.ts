import { Store } from "@tanstack/react-store";
import type { RelayClientAdapter } from "./relay-adapter.ts";
import type { WireFrameEvent } from "./rpc-socket.ts";

const MAX_WIRE_FRAMES = 200;

export interface WireFrameState {
	frames: WireFrameEvent[];
}

export const wireFrameStore = new Store<WireFrameState>({
	frames: [],
});

export function appendWireFrame(event: WireFrameEvent): void {
	wireFrameStore.setState((prev) => {
		const next = [...prev.frames, event];
		if (next.length > MAX_WIRE_FRAMES) {
			return { frames: next.slice(next.length - MAX_WIRE_FRAMES) };
		}
		return { frames: next };
	});
}

export function clearWireFrames(): void {
	wireFrameStore.setState(() => ({ frames: [] }));
}

let activeUnsubscribe: (() => void) | null = null;

export function attachWireFrameRelay(adapter: RelayClientAdapter): () => void {
	if (activeUnsubscribe) {
		activeUnsubscribe();
		activeUnsubscribe = null;
	}
	activeUnsubscribe = adapter.onWireFrame((event) => {
		appendWireFrame(event);
	});
	return activeUnsubscribe;
}
