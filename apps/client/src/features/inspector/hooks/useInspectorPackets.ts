import { useSelector } from "@tanstack/react-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	chatStore,
	setInspectedEntryId,
	useRoomMessages,
	useRoomTransfers,
} from "@/features/chat";
import { sessionStore } from "@/features/session";
import { getRelayMode, wireFrameStore } from "@/transport";
import {
	buildRoomPacketStream,
	computeStreamStats,
	filterPackets,
	type InspectorPacket,
	type InspectorTab,
	type StreamFilter,
	wireFrameToInspectorPacket,
} from "../model/packet-model";

export function useInspectorPackets(roomId: string) {
	const messages = useRoomMessages(roomId);
	const transfers = useRoomTransfers(roomId);
	const inspectedEntryId = useSelector(
		chatStore,
		(state) => state.inspectedEntryId,
	);
	const inspectNonce = useSelector(chatStore, (state) => state.inspectNonce);
	const wireFrames = useSelector(wireFrameStore, (state) => state.frames);
	const liveFrameCount = wireFrames.length;

	const clientId = useSelector(sessionStore, (state) => state.clientId);
	const displayName = useSelector(sessionStore, (state) => state.displayName);
	const method = useSelector(sessionStore, (state) => state.method);
	const aesEngine = useSelector(sessionStore, (state) => state.aesEngine);
	const metrics = useSelector(sessionStore, (state) => state.metrics);
	const handshakeCount = useSelector(
		sessionStore,
		(state) => state.handshakeCount,
	);
	const lastHandshakeAt = useSelector(
		sessionStore,
		(state) => state.lastHandshakeAt,
	);

	const [activeTab, setActiveTab] = useState<InspectorTab>("stream");
	const [streamFilter, setStreamFilter] = useState<StreamFilter>("all");
	const [isPaused, setIsPaused] = useState(false);
	const [pausedPackets, setPausedPackets] = useState<InspectorPacket[] | null>(
		null,
	);
	const [selectedPacketId, setSelectedPacketId] = useState<string | null>(null);

	const lastHandledInspectNonceRef = useRef(0);

	const roomPackets = useMemo(
		() =>
			buildRoomPacketStream({
				roomId,
				messages,
				transfers,
				method,
				defaultAesEngine: aesEngine,
				metrics,
				clientId,
				clientName: displayName,
				handshakeCount,
				lastHandshakeAt,
			}),
		[
			roomId,
			messages,
			transfers,
			method,
			aesEngine,
			metrics,
			clientId,
			displayName,
			handshakeCount,
			lastHandshakeAt,
		],
	);

	const livePackets = useMemo(() => {
		if (wireFrames.length === 0) {
			return roomPackets;
		}

		const mappedWirePackets = wireFrames.map((frame) =>
			wireFrameToInspectorPacket(frame, {
				roomId,
				method,
				aesEngine,
				clientId,
			}),
		);
		const capturedEntryIds = new Set<string>();
		let hasLiveHandshake = false;
		for (const packet of mappedWirePackets) {
			if (packet.sourceEntryId) {
				capturedEntryIds.add(packet.sourceEntryId);
			}
			if (packet.kind === "handshake") {
				hasLiveHandshake = true;
			}
		}

		const isWsRelay = getRelayMode() === "ws";
		const remainingRoomPackets = roomPackets.filter((packet) => {
			if (isWsRelay && hasLiveHandshake && packet.kind === "handshake") {
				return false;
			}
			if (packet.sourceEntryId && capturedEntryIds.has(packet.sourceEntryId)) {
				return false;
			}
			return true;
		});

		return [...mappedWirePackets, ...remainingRoomPackets].sort(
			(a, b) => b.timestamp - a.timestamp,
		);
	}, [wireFrames, roomPackets, roomId, method, aesEngine, clientId]);

	useEffect(() => {
		if (
			!inspectedEntryId ||
			inspectNonce <= lastHandledInspectNonceRef.current
		) {
			return;
		}
		const targetPacket = livePackets.find(
			(packet) => packet.sourceEntryId === inspectedEntryId,
		);
		if (!targetPacket) {
			return;
		}
		lastHandledInspectNonceRef.current = inspectNonce;
		setIsPaused(false);
		setPausedPackets(null);
		setSelectedPacketId(targetPacket.id);
		setActiveTab("frame");
	}, [inspectedEntryId, inspectNonce, livePackets]);

	const activePackets = isPaused && pausedPackets ? pausedPackets : livePackets;
	const bufferedCount =
		isPaused && pausedPackets
			? Math.max(0, livePackets.length - pausedPackets.length)
			: 0;
	const filteredPackets = useMemo(
		() => filterPackets(activePackets, streamFilter),
		[activePackets, streamFilter],
	);
	const streamStats = useMemo(
		() => computeStreamStats(activePackets),
		[activePackets],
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
			setPausedPackets(null);
		} else {
			setIsPaused(true);
			setPausedPackets(livePackets);
		}
	}, [isPaused, livePackets]);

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
		isPaused,
		bufferedCount,
		liveFrameCount,
		activePackets,
		filteredPackets,
		streamStats,
		resolvedFrameIndex,
		selectedPacket,
		selectPacketAndInspect,
		handleTogglePause,
		handleSelectPreviousFrame,
		handleSelectNextFrame,
	};
}
