import { Store } from "@tanstack/react-store";
import type { RelayClientAdapter } from "./relay-adapter.ts";
import type { WireFrameEvent } from "./rpc-socket.ts";

const MAX_WIRE_FRAMES = 200;

interface WireFrameState {
	frames: WireFrameEvent[];
	/** Monotonic counter of all captured frames since the last clear. */
	totalCapturedCount: number;
}

export const wireFrameStore = new Store<WireFrameState>({
	frames: [],
	totalCapturedCount: 0,
});

let pendingFrames: WireFrameEvent[] = [];
let flushRafId: number | null = null;

function flushPendingWireFrames(): void {
	flushRafId = null;
	if (pendingFrames.length === 0) {
		return;
	}
	const batch = pendingFrames;
	pendingFrames = [];
	wireFrameStore.setState((prev) => {
		const combined = [...prev.frames, ...batch];
		const frames =
			combined.length > MAX_WIRE_FRAMES
				? combined.slice(combined.length - MAX_WIRE_FRAMES)
				: combined;
		return {
			frames,
			totalCapturedCount: prev.totalCapturedCount + batch.length,
		};
	});
}

function appendWireFrame(event: WireFrameEvent): void {
	pendingFrames.push(event);
	if (typeof requestAnimationFrame !== "function") {
		flushPendingWireFrames();
		return;
	}
	if (flushRafId === null) {
		flushRafId = requestAnimationFrame(flushPendingWireFrames);
	}
}

export function clearWireFrames(): void {
	pendingFrames = [];
	if (flushRafId !== null && typeof cancelAnimationFrame === "function") {
		cancelAnimationFrame(flushRafId);
		flushRafId = null;
	}
	wireFrameStore.setState(() => ({ frames: [], totalCapturedCount: 0 }));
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
