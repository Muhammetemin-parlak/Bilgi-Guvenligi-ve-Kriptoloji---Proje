import type { InspectorPacket, StreamFilter, StreamStats } from "./types.ts";

export function filterPackets(
	packets: InspectorPacket[],
	filter: StreamFilter,
): InspectorPacket[] {
	switch (filter) {
		case "secure":
			return packets.filter(
				(packet) => packet.kind !== "handshake" && packet.mode === "SECURE",
			);
		case "insecure":
			return packets.filter((packet) => packet.mode === "INSECURE");
		case "handshake":
			return packets.filter((packet) => packet.kind === "handshake");
		default:
			return packets;
	}
}

export function computeStreamStats(packets: InspectorPacket[]): StreamStats {
	let secureCount = 0;
	let insecureCount = 0;
	let handshakeCount = 0;
	let totalWireBytes = 0;

	for (const packet of packets) {
		totalWireBytes += packet.wireBytes;
		if (packet.kind === "handshake") {
			handshakeCount += 1;
		} else if (packet.mode === "SECURE") {
			secureCount += 1;
		} else {
			insecureCount += 1;
		}
	}

	const payloadTotal = secureCount + insecureCount;
	const secureRatioPercent =
		payloadTotal === 0 ? 100 : Math.round((secureCount / payloadTotal) * 100);

	return {
		totalCount: packets.length,
		secureCount,
		insecureCount,
		handshakeCount,
		secureRatioPercent,
		totalWireBytes,
	};
}

export function getWiresharkFilterFromWsUrl(wsUrl: string): string {
	let port = "3001";
	try {
		const parsed = new URL(wsUrl);
		if (parsed.port) {
			port = parsed.port;
		}
	} catch {
		const match = /:(\d{2,5})(?:\/|$)/.exec(wsUrl);
		if (match?.[1]) {
			port = match[1];
		}
	}
	return `tcp.port == ${port} && websocket`;
}
