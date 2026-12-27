import type { AesEngine, SecurityMode } from "@kripto/protocol";
import {
	hasTransferBlobUrl,
	revokeTransferBlob,
	storeTransferObjectUrl,
} from "@/features/files";
import { roomStore } from "@/features/rooms";
import { sessionStore } from "@/features/session";
import { allowMissingFileSignature } from "@/lib/app-config";
import { computeFileSha256 } from "@/lib/encoding";
import { deriveMimeTypeFromFilename } from "@/lib/file-classification";
import { getRelayAdapter, isRelayConnected } from "@/transport";
import type {
	ChatMessage,
	FileTransferItem,
	ResolvedTransferAuthorVerification,
} from "@/types/domain";
import { getFileDescription } from "../composer/attachment-metadata";
import { resolveEffectiveSecurityMode } from "../composer/composer-encryption";
import {
	enqueueAutoImageDownloads,
	isAutoDownloadableImage,
	registerAutoDownloadRunner,
} from "./auto-download-queue";
import { sendMessage } from "./chat-messaging";
import {
	abortWsTransfer,
	activeWsTransferControllers,
	chatStore,
	getRoomGeneration,
	pendingUploadFiles,
	updateMessageItem,
	updateTransferById,
	updateTransferItem,
} from "./chat-state";

function runFileUpload(
	roomId: string,
	transfer: Pick<FileTransferItem, "transferId" | "description">,
	file: File,
	mode: SecurityMode,
	aesEngine: AesEngine,
	generation: number,
): void {
	if (activeWsTransferControllers.has(transfer.transferId)) {
		return;
	}
	const controller = new AbortController();
	activeWsTransferControllers.set(transfer.transferId, controller);
	void getRelayAdapter()
		.sendFile(
			{
				transferId: transfer.transferId,
				roomId,
				file,
				...(transfer.description ? { description: transfer.description } : {}),
				mode,
				aesEngine,
			},
			{
				signal: controller.signal,
				onProgress: (progress) => {
					if (getRoomGeneration(roomId) !== generation) {
						return;
					}
					const isDone = progress >= 100;
					updateTransferItem(
						roomId,
						transfer.transferId,
						(current) => ({
							...current,
							progress,
							status: isDone ? "completed" : "transferring",
						}),
						{ skipPersist: !isDone },
					);
				},
			},
		)
		.then((result) => {
			activeWsTransferControllers.delete(transfer.transferId);
			pendingUploadFiles.delete(transfer.transferId);
			if (getRoomGeneration(roomId) !== generation) {
				return;
			}
			updateTransferItem(roomId, transfer.transferId, (current) => ({
				...current,
				sha256: result.sha256 || current.sha256,
				progress: 100,
				status: "completed",
				errorReason: undefined,
			}));
		})
		.catch((error: unknown) => {
			activeWsTransferControllers.delete(transfer.transferId);
			if (
				controller.signal.aborted ||
				getRoomGeneration(roomId) !== generation
			) {
				return;
			}
			updateTransferItem(roomId, transfer.transferId, (current) => ({
				...current,
				status: "failed",
				progress: 0,
				errorReason:
					error instanceof Error ? error.message : "Dosya gönderilemedi.",
			}));
		});
}

async function runFileDownload(
	roomId: string,
	transferId: string,
): Promise<void> {
	if (!isRelayConnected() || activeWsTransferControllers.has(transferId)) {
		return;
	}
	const generation = getRoomGeneration(roomId);
	const controller = new AbortController();
	activeWsTransferControllers.set(transferId, controller);

	updateTransferItem(roomId, transferId, (item) => ({
		...item,
		direction: "download",
		status: "transferring",
		errorReason: undefined,
		progress: 0,
	}));

	try {
		const blob = await getRelayAdapter().downloadFile(roomId, transferId, {
			signal: controller.signal,
			onProgress: (progress) => {
				if (getRoomGeneration(roomId) !== generation) {
					return;
				}
				updateTransferItem(
					roomId,
					transferId,
					(item) => ({
						...item,
						progress,
						status: progress >= 100 ? "completed" : "transferring",
					}),
					{ skipPersist: progress < 100 },
				);
			},
		});

		activeWsTransferControllers.delete(transferId);
		if (getRoomGeneration(roomId) !== generation) {
			return;
		}
		if (!blob) {
			updateTransferItem(roomId, transferId, (item) => ({
				...item,
				status: "failed",
				errorReason: item.errorReason || "Dosya indirilemedi.",
			}));
			return;
		}
		const matched = (chatStore.state.transfersByRoom[roomId] ?? []).find(
			(item) => item.transferId === transferId,
		);
		const fileName = matched?.fileName ?? transferId;
		const mimeType = deriveMimeTypeFromFilename(
			fileName,
			matched?.mimeType || blob.type || "application/octet-stream",
		);
		if (!hasTransferBlobUrl(transferId)) {
			storeTransferObjectUrl(
				transferId,
				new File([blob], fileName, { type: mimeType }),
				mimeType,
			);
		}
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			progress: 100,
			status: "completed",
			errorReason: undefined,
		}));
	} catch (error: unknown) {
		activeWsTransferControllers.delete(transferId);
		if (controller.signal.aborted || getRoomGeneration(roomId) !== generation) {
			return;
		}
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			status: "failed",
			errorReason:
				error instanceof Error ? error.message : "Dosya indirilemedi.",
		}));
	}
}

registerAutoDownloadRunner(runFileDownload);

export function sendMessageWithAttachments(
	roomId: string,
	payload: {
		text: string;
		files: File[];
		modeOverride?: SecurityMode;
		aesEngine?: AesEngine;
	},
): void {
	const trimmed = payload.text.trim();
	const files = payload.files;
	if (!trimmed && files.length === 0) {
		return;
	}

	if (files.length === 0) {
		sendMessage(roomId, trimmed, payload.modeOverride, payload.aesEngine);
		return;
	}

	const generation = getRoomGeneration(roomId);
	const session = sessionStore.state;
	const resolvedMode = resolveEffectiveSecurityMode(
		payload.modeOverride,
		session.mode,
	);
	const resolvedEngine =
		resolvedMode === "SECURE"
			? (payload.aesEngine ?? session.aesEngine)
			: undefined;
	const now = Date.now();
	const messageId = `msg-${now}-${Math.random().toString(36).slice(2, 7)}`;
	const connected = isRelayConnected();

	const createdTransfers: FileTransferItem[] = files.map((file, idx) => {
		const transferId = `file-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
		const resolvedMime =
			deriveMimeTypeFromFilename(file.name, file.type) ||
			"application/octet-stream";
		const description = getFileDescription(file);
		storeTransferObjectUrl(transferId, file, resolvedMime);
		return {
			transferId,
			roomId,
			from: session.clientId,
			fromName: session.displayName,
			fileName: file.name,
			mimeType: resolvedMime,
			...(description ? { description } : {}),
			sizeBytes: file.size,
			sha256: "",
			mode: resolvedMode,
			...(resolvedEngine ? { aesEngine: resolvedEngine } : {}),
			direction: "upload",
			status: connected ? "transferring" : "failed",
			progress: 0,
			...(!connected ? { errorReason: "Sunucu bağlantısı yok." } : {}),
			timestamp: now,
		};
	});

	const unifiedMessage: ChatMessage = {
		id: messageId,
		roomId,
		from: session.clientId,
		fromName: session.displayName,
		mode: resolvedMode,
		...(resolvedEngine ? { aesEngine: resolvedEngine } : {}),
		text: trimmed,
		attachmentIds: createdTransfers.map((item) => item.transferId),
		timestamp: now,
		status: trimmed.length > 0 ? (connected ? "sending" : "failed") : "sent",
		...(trimmed.length > 0 && !connected
			? { errorReason: "Sunucu bağlantısı yok." }
			: {}),
	};

	chatStore.setState((prev) => ({
		...prev,
		messagesByRoom: {
			...prev.messagesByRoom,
			[roomId]: [...(prev.messagesByRoom[roomId] ?? []), unifiedMessage],
		},
		transfersByRoom: {
			...prev.transfersByRoom,
			[roomId]: [...(prev.transfersByRoom[roomId] ?? []), ...createdTransfers],
		},
	}));

	createdTransfers.forEach((transfer, idx) => {
		const file = files[idx];
		if (file) {
			pendingUploadFiles.set(transfer.transferId, file);
		}
	});

	if (connected) {
		if (trimmed.length > 0) {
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

		createdTransfers.forEach((transfer, idx) => {
			const file = files[idx];
			if (!file) {
				return;
			}
			runFileUpload(
				roomId,
				transfer,
				file,
				resolvedMode,
				resolvedEngine ?? session.aesEngine,
				generation,
			);
		});
		return;
	}

	createdTransfers.forEach((transfer, idx) => {
		const file = files[idx];
		if (!file) {
			return;
		}
		void computeFileSha256(file)
			.then((sha256) => {
				if (getRoomGeneration(roomId) !== generation) {
					return;
				}
				updateTransferItem(roomId, transfer.transferId, (current) => ({
					...current,
					sha256,
				}));
			})
			.catch(() => {
				// Leave sha256 empty if hashing fails rather than showing a synthetic digest.
			});
	});
}

export function startFileDownload(roomId: string, transferId: string): void {
	const target = (chatStore.state.transfersByRoom[roomId] ?? []).find(
		(item) => item.transferId === transferId,
	);
	if (target) {
		if (target.authorVerification === "invalid") {
			return;
		}
		if (
			target.authorVerification === "missing" &&
			!allowMissingFileSignature()
		) {
			return;
		}
	}
	void runFileDownload(roomId, transferId);
}

export function cancelFileTransfer(roomId: string, transferId: string): void {
	abortWsTransfer(transferId);

	const target = (chatStore.state.transfersByRoom[roomId] ?? []).find(
		(item) => item.transferId === transferId,
	);
	if (!target) {
		return;
	}

	if (target.direction === "upload") {
		pendingUploadFiles.delete(transferId);
		revokeTransferBlob(transferId);
		chatStore.setState((prev) => ({
			...prev,
			transfersByRoom: {
				...prev.transfersByRoom,
				[roomId]: (prev.transfersByRoom[roomId] ?? []).filter(
					(item) => item.transferId !== transferId,
				),
			},
			messagesByRoom: {
				...prev.messagesByRoom,
				[roomId]: (prev.messagesByRoom[roomId] ?? []).flatMap((msg) => {
					if (!msg.attachmentIds?.includes(transferId)) {
						return [msg];
					}
					const remaining = msg.attachmentIds.filter((id) => id !== transferId);
					if (remaining.length === 0 && msg.text.trim().length === 0) {
						return [];
					}
					return [
						{
							...msg,
							attachmentIds: remaining.length > 0 ? remaining : undefined,
						},
					];
				}),
			},
		}));
		return;
	}

	updateTransferItem(roomId, transferId, (item) => ({
		...item,
		status: "pending",
		progress: 0,
		errorReason: undefined,
	}));
}

export function cancelUploadBatch(roomId: string, transferIds: string[]): void {
	for (const transferId of transferIds) {
		cancelFileTransfer(roomId, transferId);
	}
}

export function retryFileTransfer(roomId: string, transferId: string): void {
	const target = (chatStore.state.transfersByRoom[roomId] ?? []).find(
		(item) => item.transferId === transferId,
	);
	if (!target) {
		return;
	}
	if (target.direction === "download") {
		startFileDownload(roomId, transferId);
		return;
	}
	if (activeWsTransferControllers.has(transferId)) {
		return;
	}
	if (!isRelayConnected()) {
		if (
			target.status === "failed" &&
			target.errorReason === "Sunucu bağlantısı yok."
		) {
			return;
		}
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			status: "failed",
			errorReason: "Sunucu bağlantısı yok.",
		}));
		return;
	}

	const file = pendingUploadFiles.get(transferId);
	if (!file) {
		const missingFileReason =
			"Dosya verisi bulunamadı; lütfen dosyayı yeniden seçin.";
		if (
			target.status === "failed" &&
			target.errorReason === missingFileReason
		) {
			return;
		}
		updateTransferItem(roomId, transferId, (item) => ({
			...item,
			status: "failed",
			errorReason: missingFileReason,
		}));
		return;
	}

	const session = sessionStore.state;
	const retryMode = session.mode;
	const retryEngine = retryMode === "SECURE" ? session.aesEngine : undefined;

	updateTransferItem(roomId, transferId, (item) => ({
		...item,
		mode: retryMode,
		aesEngine: retryEngine,
		status: "transferring",
		progress: 0,
		errorReason: undefined,
		timestamp: Date.now(),
	}));

	runFileUpload(
		roomId,
		target,
		file,
		retryMode,
		retryEngine ?? session.aesEngine,
		getRoomGeneration(roomId),
	);
}

export function ingestIncomingTransferStart(transfer: FileTransferItem): void {
	let inserted = false;
	chatStore.setState((prev) => {
		const existing = prev.transfersByRoom[transfer.roomId] ?? [];
		if (existing.some((item) => item.transferId === transfer.transferId)) {
			return prev;
		}
		inserted = true;
		return {
			...prev,
			transfersByRoom: {
				...prev.transfersByRoom,
				[transfer.roomId]: [...existing, transfer],
			},
		};
	});

	if (
		inserted &&
		transfer.status === "pending" &&
		isAutoDownloadableImage(transfer) &&
		roomStore.state.joinedRoomIds.includes(transfer.roomId)
	) {
		enqueueAutoImageDownloads(transfer.roomId, [transfer]);
	}
}

export function completeIncomingTransfer(
	transferId: string,
	sha256?: string,
): void {
	updateTransferById(transferId, (item) => ({
		...item,
		progress: 100,
		status: "completed",
		errorReason: undefined,
		...(sha256 ? { sha256 } : {}),
	}));
}

export function failIncomingTransfer(
	transferId: string,
	errorReason: string,
): void {
	updateTransferById(transferId, (item) => ({
		...item,
		status: "failed",
		errorReason,
	}));
}

export function setTransferAuthorVerification(
	transferId: string,
	status: ResolvedTransferAuthorVerification,
	errorReason?: string,
	senderFingerprintHex?: string,
): void {
	updateTransferById(transferId, (item) => ({
		...item,
		authorVerification: status,
		...(senderFingerprintHex ? { senderFingerprintHex } : {}),
		...(status === "invalid" && errorReason ? { errorReason } : {}),
	}));
}
