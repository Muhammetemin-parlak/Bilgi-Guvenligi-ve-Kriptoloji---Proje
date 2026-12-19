import {
	chatStore,
	completeIncomingTransfer,
	failIncomingTransfer,
	ingestIncomingMessage,
	ingestIncomingTransferStart,
	purgeRoomChatData,
	resetRoomHistoryLoaded,
	setTransferAuthorVerification,
} from "@/features/chat";
import { storeTransferObjectUrl } from "@/features/files";
import {
	applyRemoteRoomDestroyed,
	applyRemoteRoomMembers,
	applyRemoteRoomUpdated,
	setRelaySyncedRoomId,
} from "@/features/rooms";
import { setSessionStatus } from "@/features/session";
import { checkBrowserCryptoCapabilities } from "@/lib/browser-capabilities";
import { deriveMimeTypeFromFilename } from "@/lib/file-classification";
import { attachWireFrameRelay, getRelayAdapter } from "@/transport";

/**
 * Subscribes once at the app boundary to forward inbound transport push
 * events and wire frames into feature stores without introducing store cycles.
 */
export function startRelayBridge(): () => void {
	if (!checkBrowserCryptoCapabilities().supported) {
		return () => {};
	}
	const adapter = getRelayAdapter();
	const unsubWire = attachWireFrameRelay(adapter);
	const unsubStatus = adapter.onStatusChange((status) => {
		setSessionStatus(status);
		if (status === "disconnected") {
			setRelaySyncedRoomId(null);
			resetRoomHistoryLoaded();
		}
	});

	// could be more scalable with typed handler map
	const unsubEvents = adapter.onEvent((event) => {
		switch (event.type) {
			case "chat.message":
				ingestIncomingMessage(event.message);
				break;
			case "room.updated":
				if (applyRemoteRoomUpdated(event.room)) {
					resetRoomHistoryLoaded(event.room.id);
				}
				break;
			case "room.destroyed":
				applyRemoteRoomDestroyed(event.roomId, event.reason);
				purgeRoomChatData(event.roomId);
				break;
			case "room.members":
				if (applyRemoteRoomMembers(event.roomId, event.members)) {
					resetRoomHistoryLoaded(event.roomId);
				}
				break;
			case "file.start":
			case "file.available":
				ingestIncomingTransferStart(event.transfer);
				break;
			case "file.complete": {
				if (event.errorReason) {
					failIncomingTransfer(event.transferId, event.errorReason);
					break;
				}
				// Binary Large Object (BLOB) data is only available if the transfer was received in this session
				if (event.blob) {
					// If the transfer was initiated in this session, we can find the original transfer metadata to get the file name and MIME type.
					const matchedTransfer = Object.values(chatStore.state.transfersByRoom)
						.flat()
						.find((item) => item.transferId === event.transferId);
					const fileName = matchedTransfer?.fileName ?? event.transferId;
					const mimeType = deriveMimeTypeFromFilename(
						fileName,
						matchedTransfer?.mimeType ||
							event.blob.type ||
							"application/octet-stream",
					);
					const file = new File([event.blob], fileName, { type: mimeType });
					storeTransferObjectUrl(event.transferId, file, mimeType);
				}
				completeIncomingTransfer(event.transferId, event.sha256);
				break;
			}
			case "file.author-verification":
				setTransferAuthorVerification(
					event.transferId,
					event.status,
					event.errorReason,
					event.senderFingerprintHex,
				);
				break;
			case "file.chunk":
			case "clients.list":
				break;
		}
	});

	let cleanedUp = false;
	return () => {
		if (cleanedUp) {
			return;
		}
		cleanedUp = true;
		unsubWire();
		unsubStatus();
		unsubEvents();
	};
}
