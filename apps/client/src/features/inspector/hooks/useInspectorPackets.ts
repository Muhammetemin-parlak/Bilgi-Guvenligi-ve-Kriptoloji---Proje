import { useSelector } from "@tanstack/react-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chatStore, setInspectedEntryId } from "@/features/chat";
import { sessionStore } from "@/features/session";
import { type WireFrameEvent, wireFrameStore } from "@/transport";
import {
	filterPackets,
	type InspectorPacket,
	type InspectorTab,
	type StreamFilter,
	wireFrameToInspectorPacket,
} from "../model/packet-model";

interface CachedWirePacketEntry {
	contextKey: string;
	packet: InspectorPacket;
}

const wirePacketCache = new WeakMap<WireFrameEvent, CachedWirePacketEntry>();

function getCachedWirePacket(
	frame: WireFrameEvent,
	contextKey: string,
	options: Parameters<typeof wireFrameToInspectorPacket>[1],
): InspectorPacket {
	const cached = wirePacketCache.get(frame);
	if (cached && cached.contextKey === contextKey) {
		return cached.packet;
	}
	const packet = wireFrameToInspectorPacket(frame, options);
	wirePacketCache.set(frame, { contextKey, packet });
	return packet;
}

interface PausedSnapshot {
	packets: InspectorPacket[];
	totalCapturedCount: number;
}

export function useInspectorPackets(roomId: string) {
	const inspectedEntryId = useSelector(
		chatStore,
		(state) => state.inspectedEntryId,
	);
	const inspectNonce = useSelector(chatStore, (state) => state.inspectNonce);
	const wireFrames = useSelector(wireFrameStore, (state) => state.frames);
	const totalCapturedCount = useSelector(
		wireFrameStore,
		(state) => state.totalCapturedCount,
	);
	const liveFrameCount = wireFrames.length;

	const clientId = useSelector(sessionStore, (state) => state.clientId);
	const method = useSelector(sessionStore, (state) => state.method);
	const aesEngine = useSelector(sessionStore, (state) => state.aesEngine);

	const [activeTab, setActiveTab] = useState<InspectorTab>("stream");
	const [streamFilter, setStreamFilter] = useState<StreamFilter>("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [isPaused, setIsPaused] = useState(false);
	const [pausedSnapshot, setPausedSnapshot] = useState<PausedSnapshot | null>(
		null,
	);
	const [selectedPacketId, setSelectedPacketId] = useState<string | null>(null);

	const lastHandledInspectNonceRef = useRef(0);

	const livePackets = useMemo(() => {
		if (isPaused || wireFrames.length === 0) {
			return [];
		}
		const contextKey = `${roomId}|${method}|${aesEngine}|${clientId}`;
		const mapperOptions = { roomId, method, aesEngine, clientId };
		return wireFrames
			.map((frame) => getCachedWirePacket(frame, contextKey, mapperOptions))
			.sort((a, b) => b.timestamp - a.timestamp);
	}, [isPaused, wireFrames, roomId, method, aesEngine, clientId]);

	useEffect(() => {
		if (
			!inspectedEntryId ||
			inspectNonce <= lastHandledInspectNonceRef.current
		) {
			return;
		}
		if (isPaused) {
			setIsPaused(false);
			setPausedSnapshot(null);
			return;
		}
		const targetPacket = livePackets.find(
			(packet) => packet.sourceEntryId === inspectedEntryId,
		);
		if (!targetPacket) {
			return;
		}
		lastHandledInspectNonceRef.current = inspectNonce;
		setSelectedPacketId(targetPacket.id);
		setActiveTab("frame");
	}, [inspectedEntryId, inspectNonce, isPaused, livePackets]);

	const activePackets =
		isPaused && pausedSnapshot ? pausedSnapshot.packets : livePackets;
	const bufferedCount =
		isPaused && pausedSnapshot
			? Math.max(0, totalCapturedCount - pausedSnapshot.totalCapturedCount)
			: 0;
	const filteredPackets = useMemo(
		() => filterPackets(activePackets, streamFilter, searchQuery),
		[activePackets, streamFilter, searchQuery],
	);

	const resolvedFrameIndex = useMemo(() => {
		if (activePackets.length === 0) {
			return -1;
		}
		if (selectedPacketId) {
			const idx = activePackets.findIndex(
				(packet) => packet.id === selectedPacketId,
			);
			if (idx >= 0) {
				return idx;
			}
		}
		return 0;
	}, [activePackets, selectedPacketId]);

	const selectedPacket =
		resolvedFrameIndex >= 0
			? (activePackets[resolvedFrameIndex] ?? null)
			: null;

	const selectPacketAndInspect = useCallback((packet: InspectorPacket) => {
		setSelectedPacketId(packet.id);
		setInspectedEntryId(packet.sourceEntryId);
		setActiveTab("frame");
	}, []);

	const handleTogglePause = useCallback(() => {
		if (isPaused) {
			setIsPaused(false);
			setPausedSnapshot(null);
		} else {
			setIsPaused(true);
			setPausedSnapshot({
				packets: livePackets,
				totalCapturedCount,
			});
		}
	}, [isPaused, livePackets, totalCapturedCount]);

	const handleSelectPreviousFrame = useCallback(() => {
		if (resolvedFrameIndex <= 0) {
			return;
		}
		const target = activePackets[resolvedFrameIndex - 1];
		if (!target) {
			return;
		}
		setSelectedPacketId(target.id);
		setInspectedEntryId(target.sourceEntryId);
	}, [activePackets, resolvedFrameIndex]);

	const handleSelectNextFrame = useCallback(() => {
		if (
			resolvedFrameIndex < 0 ||
			resolvedFrameIndex >= activePackets.length - 1
		) {
			return;
		}
		const target = activePackets[resolvedFrameIndex + 1];
		if (!target) {
			return;
		}
		setSelectedPacketId(target.id);
		setInspectedEntryId(target.sourceEntryId);
	}, [activePackets, resolvedFrameIndex]);

	return {
		activeTab,
		setActiveTab,
		streamFilter,
		setStreamFilter,
		searchQuery,
		setSearchQuery,
		isPaused,
		bufferedCount,
		liveFrameCount,
		activePackets,
		filteredPackets,
		resolvedFrameIndex,
		selectedPacket,
		selectPacketAndInspect,
		handleTogglePause,
		handleSelectPreviousFrame,
		handleSelectNextFrame,
	};
}
