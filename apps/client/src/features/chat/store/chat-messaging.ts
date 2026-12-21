import type { AesEngine, SecurityMode } from "@kripto/protocol";
import { roomStore } from "@/features/rooms";
import { sessionStore } from "@/features/session";
import { getRelayAdapter, isRelayConnected } from "@/transport";
import type { ChatMessage, SystemMessageTone } from "@/types/domain";
import { resolveEffectiveSecurityMode } from "../composer/composer-encryption";
import { chatStore, updateMessageItem } from "./chat-state";

export function sendMessage(
	roomId: string,
	text: string,
	modeOverride?: SecurityMode,
	aesEngine?: AesEngine,
): void {
	const trimmed = text.trim();
	if (!trimmed) {
		return;
	}

	const session = sessionStore.state;
	const resolvedMode = resolveEffectiveSecurityMode(modeOverride, session.mode);
	const resolvedEngine =
		resolvedMode === "SECURE" ? (aesEngine ?? session.aesEngine) : undefined;
	const messageId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
	const connected = isRelayConnected();

	const newMessage: ChatMessage = {
		id: messageId,
		roomId,
		from: session.clientId,
		fromName: session.displayName,
		mode: resolvedMode,
		...(resolvedEngine ? { aesEngine: resolvedEngine } : {}),
		text: trimmed,
		timestamp: Date.now(),
		status: connected ? "sending" : "failed",
		...(!connected ? { errorReason: "Sunucu bağlantısı yok." } : {}),
	};

	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: [...(prev.messagesByRoom[roomId] ?? []), newMessage],
		},
	}));

	if (!connected) {
		return;
	}

	void getRelayAdapter()
		.sendMessage({
			messageId,
			roomId,
			text: trimmed,
			mode: resolvedMode,
			aesEngine: resolvedEngine ?? session.aesEngine,
		})
		.then(() => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "sent",
				errorReason: undefined,
			}));
		})
		.catch((error: unknown) => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "failed",
				errorReason:
					error instanceof Error ? error.message : "Mesaj gönderilemedi.",
			}));
		});
}

export function retryMessage(roomId: string, messageId: string): void {
	const target = (chatStore.state.messagesByRoom[roomId] ?? []).find(
		(item) => item.id === messageId,
	);
	if (!target) {
		return;
	}

	if (!isRelayConnected()) {
		if (
			target.status === "failed" &&
			target.errorReason === "Sunucu bağlantısı yok."
		) {
			return;
		}
		updateMessageItem(roomId, messageId, (item) => ({
			...item,
			status: "failed",
			errorReason: "Sunucu bağlantısı yok.",
		}));
		return;
	}

	const session = sessionStore.state;
	const retryMode = session.mode;
	const retryEngine = retryMode === "SECURE" ? session.aesEngine : undefined;

	updateMessageItem(roomId, messageId, (item) => ({
		...item,
		mode: retryMode,
		aesEngine: retryEngine,
		status: "sending",
		errorReason: undefined,
		timestamp: Date.now(),
	}));

	void getRelayAdapter()
		.sendMessage({
			messageId,
			roomId,
			text: target.text,
			mode: retryMode,
			aesEngine: retryEngine ?? session.aesEngine,
		})
		.then(() => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "sent",
				errorReason: undefined,
			}));
		})
		.catch((error: unknown) => {
			updateMessageItem(roomId, messageId, (item) => ({
				...item,
				status: "failed",
				errorReason:
					error instanceof Error ? error.message : "Mesaj gönderilemedi.",
			}));
		});
}

export function dismissFailedMessage(roomId: string, messageId: string): void {
	chatStore.setState((state) => {
		const existing = state.messagesByRoom[roomId] ?? [];
		const next = existing.filter((item) => item.id !== messageId);
		if (next.length === existing.length) {
			return state;
		}
		return {
			...state,
			messagesByRoom: {
				...state.messagesByRoom,
				[roomId]: next,
			},
		};
	});
}

export function appendSystemMessage(
	roomId: string,
	text: string,
	systemTone: SystemMessageTone = "info",
): void {
	const trimmed = text.trim();
	if (!trimmed) {
		return;
	}
	const room = roomStore.state.rooms.find((item) => item.id === roomId);
	const systemMessage: ChatMessage = {
		id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
		roomId,
		from: "system",
		fromName: "Sistem",
		mode: room?.mode ?? "SECURE",
		text: trimmed,
		timestamp: Date.now(),
		status: "sent",
		isSystem: true,
		systemTone,
	};

	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: [...(prev.messagesByRoom[roomId] ?? []), systemMessage],
		},
	}));
}

export function ingestIncomingMessage(message: ChatMessage): void {
	chatStore.setState((prev) => {
		const existing = prev.messagesByRoom[message.roomId] ?? [];
		if (existing.some((item) => item.id === message.id)) {
			return prev;
		}
		return {
			...prev,
			messagesByRoom: {
				...prev.messagesByRoom,
				[message.roomId]: [...existing, message],
			},
		};
	});
}
