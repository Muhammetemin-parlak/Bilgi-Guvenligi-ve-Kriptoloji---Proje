import type { InspectorPacket, StreamFilter } from "./types.ts";

export function filterPackets(
	packets: InspectorPacket[],
	filter: StreamFilter,
	searchQuery = "",
): InspectorPacket[] {
	let filtered: InspectorPacket[];
	switch (filter) {
		case "messages":
			filtered = packets.filter(
				(packet) =>
					packet.envelopeType === "chat.message" ||
					packet.envelopeType === "message.send",
			);
			break;
		case "files":
			filtered = packets.filter((packet) => packet.kind === "transfer");
			break;
		case "handshake":
			filtered = packets.filter((packet) => packet.kind === "handshake");
			break;
		case "secure":
			filtered = packets.filter(
				(packet) => packet.kind !== "handshake" && packet.mode === "SECURE",
			);
			break;
		case "insecure":
			filtered = packets.filter((packet) => packet.mode === "INSECURE");
			break;
		case "errors":
			filtered = packets.filter((packet) =>
				packet.envelopeType.startsWith("res.error"),
			);
			break;
		default:
			filtered = packets;
			break;
	}

	const query = searchQuery.trim().toLocaleLowerCase("tr-TR");
	if (!query) {
		return filtered;
	}

	return filtered.filter((packet) => {
		if (packet.envelopeType.toLocaleLowerCase("tr-TR").includes(query)) {
			return true;
		}
		if (packet.senderName.toLocaleLowerCase("tr-TR").includes(query)) {
			return true;
		}
		if (packet.sourceEntryId?.toLocaleLowerCase("tr-TR").includes(query)) {
			return true;
		}
		if (packet.seq !== null && `seq ${packet.seq}`.includes(query)) {
			return true;
		}
		if (packet.plaintextPreview.toLocaleLowerCase("tr-TR").includes(query)) {
			return true;
		}
		return false;
	});
}
