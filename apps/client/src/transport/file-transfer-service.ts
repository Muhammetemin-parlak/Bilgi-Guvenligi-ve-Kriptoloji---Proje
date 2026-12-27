import { computeDeviceFingerprintHex } from "@kripto/crypto";
import {
	type AesEngine,
	buildFileAuthorshipSigningBytes,
	FILE_CHUNK_SIZE_BYTES,
	type SecurityMode,
} from "@kripto/protocol";
import { allowMissingFileSignature } from "../lib/app-config.ts";
import type {
	FileTransferItem,
	ResolvedTransferAuthorVerification,
	SendFileInput,
} from "../types/domain.ts";
import type { CryptoBridge } from "./crypto-bridge.ts";
import {
	asNumber,
	asSeq,
	asString,
	createAbortError,
	createId,
	parseFileTransferItem,
	toErrorMessage,
} from "./parsers.ts";
import type { RelayPushEvent, SendFileCallbacks } from "./relay-adapter.ts";
import type { RpcSocket } from "./rpc-socket.ts";

/** Payload size of a single `file.chunk` frame: 64 KiB. */
export const WS_FILE_CHUNK_SIZE_BYTES = FILE_CHUNK_SIZE_BYTES;

interface FileTransferServiceOptions {
	rpc: RpcSocket;
	cryptoBridge: CryptoBridge;
	fileTransferTimeoutMs: number;
	getDisplayName: () => string;
	getActiveRoomId: () => string | null;
	getSecurityMode: () => SecurityMode;
	getAesEngine: () => AesEngine;
	/** Sender clientId bound into the file authorship signature. */
	getClientId?: () => string;
	emitEvent: (event: RelayPushEvent) => void;
}

interface PendingDownload {
	roomId: string;
	transferId: string;
	resolve: (blob: Blob | null) => void;
	metadata: FileTransferItem | null;
	authorVerificationPromise: Promise<ResolvedTransferAuthorVerification> | null;
	chunks: Uint8Array[];
	receivedBytes: number;
	queue: Promise<void>;
	timer: ReturnType<typeof setTimeout>;
	callbacks?: SendFileCallbacks;
	signal?: AbortSignal;
	onAbort?: () => void;
}

const EMPTY_BYTES = new Uint8Array(0);

function throwIfAborted(signal: AbortSignal): void {
	if (signal.aborted) {
		throw createAbortError("Aktarım iptal edildi.");
	}
}

function createBlobFromBytes(bytes: Uint8Array, mimeType: string): Blob | null {
	if (typeof Blob === "undefined") {
		return null;
	}
	return new Blob([bytes as BlobPart], { type: mimeType });
}

/**
 * Chunked 64 KiB upload and streaming download reassembly for the WebSocket
 * relay transport, with end-to-end ECDSA P-256 authorship & SHA-256 checks.
 */
export class FileTransferService {
	private readonly rpc: RpcSocket;
	private readonly cryptoBridge: CryptoBridge;
	private readonly fileTransferTimeoutMs: number;
	private readonly getDisplayName: () => string;
	private readonly getActiveRoomId: () => string | null;
	private readonly getSecurityMode: () => SecurityMode;
	private readonly getAesEngine: () => AesEngine;
	private readonly getClientId: () => string;
	private readonly emitEvent: (event: RelayPushEvent) => void;

	private readonly activeUploads = new Map<string, AbortController>();
	private readonly pendingDownloads = new Map<string, PendingDownload>();

	constructor(options: FileTransferServiceOptions) {
		this.rpc = options.rpc;
		this.cryptoBridge = options.cryptoBridge;
		this.fileTransferTimeoutMs = options.fileTransferTimeoutMs;
		this.getDisplayName = options.getDisplayName;
		this.getActiveRoomId = options.getActiveRoomId;
		this.getSecurityMode = options.getSecurityMode;
		this.getAesEngine = options.getAesEngine;
		this.getClientId = options.getClientId ?? (() => "");
		this.emitEvent = options.emitEvent;
	}

	public async uploadFile(
		input: SendFileInput,
		callbacks?: SendFileCallbacks,
	): Promise<FileTransferItem> {
		if (this.rpc.status !== "open") {
			throw new Error("Dosya göndermek için bağlantı açık olmalı.");
		}
		if (input.file.size <= 0) {
			throw new Error("Boş dosyalar aktarılamaz.");
		}

		const transferId = input.transferId ?? createId("transfer");
		const controller = new AbortController();
		this.activeUploads.set(transferId, controller);

		const parentSignal = callbacks?.signal;
		const onParentAbort = (): void => {
			controller.abort();
		};
		if (parentSignal) {
			if (parentSignal.aborted) {
				controller.abort();
			} else {
				parentSignal.addEventListener("abort", onParentAbort, { once: true });
			}
		}

		const mode = input.mode;
		const aesEngine = input.aesEngine;
		const fileName = input.file.name || "dosya";
		const mimeType = input.file.type || "application/octet-stream";
		const totalChunks = Math.max(
			1,
			Math.ceil(input.file.size / WS_FILE_CHUNK_SIZE_BYTES),
		);

		const transfer: FileTransferItem = {
			transferId,
			roomId: input.roomId,
			from: "self",
			fromName: this.getDisplayName(),
			fileName,
			mimeType,
			...(input.description ? { description: input.description } : {}),
			sizeBytes: input.file.size,
			sha256: "",
			mode,
			...(mode === "SECURE" ? { aesEngine } : {}),
			direction: "upload",
			status: "transferring",
			progress: 0,
			timestamp: Date.now(),
		};

		try {
			throwIfAborted(controller.signal);
			callbacks?.onStatusChange?.("transferring");
			callbacks?.onProgress?.(0);

			transfer.sha256 = await this.cryptoBridge.files.computeSha256(input.file);

			const senderPublicKeyBase64 =
				await this.cryptoBridge.identity.getPublicKeyBase64();
			const signingBytes = buildFileAuthorshipSigningBytes({
				transferId,
				roomId: input.roomId ?? "",
				from: this.getClientId(),
				fileName,
				mimeType,
				sizeBytes: input.file.size,
				totalChunks,
				sha256: transfer.sha256,
			});
			const authorSignatureBase64 =
				await this.cryptoBridge.signatures.signBytes(signingBytes);
			transfer.senderPublicKeyBase64 = senderPublicKeyBase64;
			transfer.authorSignatureBase64 = authorSignatureBase64;
			transfer.wireRoomId = input.roomId ?? "";
			transfer.totalChunks = totalChunks;
			transfer.authorVerification = "verified";
			try {
				transfer.senderFingerprintHex =
					await this.cryptoBridge.identity.getFingerprintHex();
			} catch {
				// Fingerprint is display-only; the signature above is authoritative.
			}

			await this.rpc.request<Record<string, unknown>, unknown>(
				"file.start",
				{
					transferId,
					to: null,
					roomId: input.roomId,
					fileName,
					mimeType,
					...(input.description ? { description: input.description } : {}),
					sizeBytes: input.file.size,
					totalChunks,
					sha256: transfer.sha256,
					mode,
					...(mode === "SECURE" ? { aesEngine } : {}),
				},
				{
					signal: controller.signal,
					timeoutMs: this.fileTransferTimeoutMs,
				},
			);

			for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
				throwIfAborted(controller.signal);

				const start = chunkIndex * WS_FILE_CHUNK_SIZE_BYTES;
				const end = Math.min(start + WS_FILE_CHUNK_SIZE_BYTES, input.file.size);
				const chunk = new Uint8Array(
					await input.file.slice(start, end).arrayBuffer(),
				);
				const encrypted = await this.cryptoBridge.files.encryptChunk({
					chunk,
					mode,
					aesEngine,
					transferId,
					chunkIndex,
					roomId: input.roomId ?? null,
				});

				throwIfAborted(controller.signal);

				await this.rpc.request<Record<string, unknown>, unknown>(
					"file.chunk",
					{
						transferId,
						roomId: input.roomId,
						chunkIndex,
						nonce: encrypted.nonce,
						seq: encrypted.seq,
						payload: encrypted.payloadBase64,
					},
					{
						signal: controller.signal,
						timeoutMs: this.fileTransferTimeoutMs,
					},
				);

				const progress = Math.round(((chunkIndex + 1) / totalChunks) * 100);
				callbacks?.onChunk?.(chunkIndex, totalChunks);
				callbacks?.onProgress?.(progress);
			}

			await this.rpc.request<Record<string, unknown>, unknown>(
				"file.end",
				{
					transferId,
					roomId: input.roomId,
					senderPublicKeyBase64: transfer.senderPublicKeyBase64,
					authorSignatureBase64: transfer.authorSignatureBase64,
				},
				{
					signal: controller.signal,
					timeoutMs: this.fileTransferTimeoutMs,
				},
			);

			transfer.status = "completed";
			transfer.progress = 100;
			callbacks?.onProgress?.(100);
			callbacks?.onStatusChange?.("completed");
			return transfer;
		} catch (error) {
			transfer.status = "failed";
			transfer.errorReason = toErrorMessage(error);
			callbacks?.onStatusChange?.("failed");
			throw error;
		} finally {
			if (parentSignal) {
				parentSignal.removeEventListener("abort", onParentAbort);
			}
			this.activeUploads.delete(transferId);
		}
	}

	public async startDownload(
		roomId: string,
		transferId: string,
		callbacks?: SendFileCallbacks,
	): Promise<Blob | null> {
		if (this.rpc.status !== "open") {
			throw new Error("Dosya indirmek için bağlantı açık olmalı.");
		}

		const signal = callbacks?.signal;
		if (signal?.aborted) {
			return null;
		}

		const existing = this.pendingDownloads.get(transferId);
		if (existing) {
			this.finishDownload(existing, null, "Yeni indirme isteği başlatıldı.");
		}

		let resolveCompletion: (blob: Blob | null) => void = () => {};
		const completion = new Promise<Blob | null>((resolve) => {
			resolveCompletion = resolve;
		});

		const timer = setTimeout(() => {
			const pending = this.pendingDownloads.get(transferId);
			if (pending) {
				this.finishDownload(
					pending,
					null,
					"Dosya indirme zaman aşımına uğradı.",
				);
			}
		}, this.fileTransferTimeoutMs);

		const pending: PendingDownload = {
			roomId,
			transferId,
			resolve: resolveCompletion,
			metadata: null,
			authorVerificationPromise: null,
			chunks: [],
			receivedBytes: 0,
			queue: Promise.resolve(),
			timer,
			callbacks,
			signal,
		};

		if (signal) {
			pending.onAbort = () => {
				this.finishDownload(pending, null, "Dosya indirme iptal edildi.");
			};
			signal.addEventListener("abort", pending.onAbort, { once: true });
		}

		this.pendingDownloads.set(transferId, pending);
		callbacks?.onStatusChange?.("pending");
		callbacks?.onProgress?.(0);

		try {
			await this.rpc.request<Record<string, unknown>, unknown>(
				"file.download",
				{ roomId, transferId },
				{ signal, timeoutMs: this.fileTransferTimeoutMs },
			);
		} catch (error) {
			this.finishDownload(pending, null, toErrorMessage(error));
			throw error instanceof Error
				? error
				: new Error("Dosya indirme isteği başarısız oldu.");
		}

		return completion;
	}

	public handleFileStartPush(
		data: Record<string, unknown>,
		available: boolean,
	): void {
		const transfer = parseFileTransferItem(data, {
			mode: this.getSecurityMode(),
			aesEngine: this.getAesEngine(),
			roomId: this.getActiveRoomId() ?? "",
		});
		transfer.authorVerification = "pending";
		if (available) {
			transfer.status = "pending";
		}
		const pending = this.pendingDownloads.get(transfer.transferId);

		const verificationPromise = this.verifyIncomingAuthorship(transfer).catch(
			() => "invalid" as const,
		);

		if (pending) {
			pending.metadata = transfer;
			pending.authorVerificationPromise = verificationPromise;
			pending.callbacks?.onStatusChange?.("transferring");
			pending.callbacks?.onProgress?.(0);
		}

		this.emitEvent({
			type: available ? "file.available" : "file.start",
			transfer,
		});
		void verificationPromise;
	}

	/**
	 * End-to-end authorship check for an incoming (`file.available`/`file.start`)
	 * or history transfer. Emits `file.author-verification` and cancels any
	 * in-flight download when the signature is invalid or (by default) missing.
	 */
	public async verifyIncomingAuthorship(
		transfer: FileTransferItem,
	): Promise<ResolvedTransferAuthorVerification> {
		const senderPublicKeyBase64 = transfer.senderPublicKeyBase64 ?? null;
		const authorSignatureBase64 = transfer.authorSignatureBase64 ?? null;
		const totalChunks = transfer.totalChunks;
		let senderFingerprintHex: string | undefined;
		if (senderPublicKeyBase64) {
			try {
				senderFingerprintHex = await computeDeviceFingerprintHex(
					senderPublicKeyBase64,
				);
			} catch {
				senderFingerprintHex = undefined;
			}
		}

		const hasAllFields =
			Boolean(senderPublicKeyBase64) &&
			Boolean(authorSignatureBase64) &&
			typeof transfer.from === "string" &&
			transfer.from.length > 0 &&
			transfer.from !== "unknown" &&
			transfer.fileName.length > 0 &&
			transfer.mimeType.length > 0 &&
			transfer.sha256.length > 0 &&
			typeof totalChunks === "number";

		if (!hasAllFields) {
			transfer.authorVerification = "missing";
			if (senderFingerprintHex) {
				transfer.senderFingerprintHex = senderFingerprintHex;
			}
			this.emitEvent({
				type: "file.author-verification",
				transferId: transfer.transferId,
				status: "missing",
				errorReason: "Dosya yazar imzası bulunamadı.",
				...(senderFingerprintHex ? { senderFingerprintHex } : {}),
			});
			this.cancelDownloadForUnverified(transfer, "missing");
			return "missing";
		}

		const ok = await this.cryptoBridge.signatures.verifyBytes(
			senderPublicKeyBase64 as string,
			buildFileAuthorshipSigningBytes({
				transferId: transfer.transferId,
				roomId: transfer.wireRoomId ?? "",
				from: transfer.from,
				fileName: transfer.fileName,
				mimeType: transfer.mimeType,
				sizeBytes: transfer.sizeBytes,
				totalChunks: totalChunks as number,
				sha256: transfer.sha256.toLowerCase(),
			}),
			authorSignatureBase64 as string,
		);
		const status = ok ? "verified" : "invalid";
		transfer.authorVerification = status;
		if (senderFingerprintHex) {
			transfer.senderFingerprintHex = senderFingerprintHex;
		}
		this.emitEvent({
			type: "file.author-verification",
			transferId: transfer.transferId,
			status,
			...(status === "invalid"
				? { errorReason: "Dosya yazar imzası doğrulanamadı." }
				: {}),
			...(senderFingerprintHex ? { senderFingerprintHex } : {}),
		});
		if (status === "invalid") {
			this.cancelDownloadForUnverified(transfer, "invalid");
		}
		return status;
	}

	private cancelDownloadForUnverified(
		transfer: FileTransferItem,
		status: "invalid" | "missing",
	): void {
		const pending = this.pendingDownloads.get(transfer.transferId);
		if (!pending) {
			return;
		}
		if (status === "missing" && allowMissingFileSignature()) {
			return;
		}
		const reason =
			status === "invalid"
				? "Dosya yazar imzası doğrulanamadı."
				: "Dosya yazar imzası bulunamadı; indirme engellendi.";
		this.failPendingDownload(pending, reason);
	}

	public handleFileChunkPush(data: Record<string, unknown>): void {
		const transferId = asString(data.transferId);
		const pending = this.pendingDownloads.get(transferId);
		if (!pending) {
			// Ignore unsolicited chunks so unknown frames cannot mutate `recvSeq` or `seenRecvNonces`.
			return;
		}

		const chunkIndex = asNumber(data.chunkIndex, 0);
		const nonce = typeof data.nonce === "string" ? data.nonce : null;
		const seq = asSeq(data.seq);
		const payload = asString(data.payload);
		const wireRoomId = typeof data.roomId === "string" ? data.roomId : "";

		const mode = pending.metadata?.mode ?? this.getSecurityMode();
		const aesEngine = pending.metadata?.aesEngine ?? this.getAesEngine();
		const aadRoomId = pending.metadata?.wireRoomId ?? wireRoomId;

		pending.queue = pending.queue
			.then(async () => {
				if (this.pendingDownloads.get(transferId) !== pending) {
					return;
				}

				const chunk = await this.cryptoBridge.files.decryptChunk({
					nonce,
					seq,
					payloadBase64: payload,
					mode,
					aesEngine,
					transferId,
					chunkIndex,
					roomId: aadRoomId,
				});

				pending.chunks.push(chunk);
				pending.receivedBytes += chunk.byteLength;

				const totalBytes = pending.metadata?.sizeBytes ?? 0;
				const progress =
					totalBytes > 0
						? Math.min(
								99,
								Math.round((pending.receivedBytes / totalBytes) * 100),
							)
						: pending.chunks.length;
				pending.callbacks?.onProgress?.(progress);

				this.emitEvent({
					type: "file.chunk",
					transferId,
					chunkIndex,
					nonce,
					seq,
					chunk,
				});
			})
			.catch((error) => {
				this.failPendingDownload(pending, toErrorMessage(error));
			});
	}

	public handleFileCompletePush(data: Record<string, unknown>): void {
		const transferId = asString(data.transferId);
		const sha256 = typeof data.sha256 === "string" ? data.sha256 : undefined;
		const pending = this.pendingDownloads.get(transferId);

		if (!pending) {
			this.emitEvent({
				type: "file.complete",
				transferId,
				blob: null,
				...(sha256 ? { sha256 } : {}),
			});
			return;
		}

		pending.queue = pending.queue
			.then(async () => {
				if (this.pendingDownloads.get(transferId) !== pending) {
					return;
				}

				if (!pending.metadata) {
					this.failPendingDownload(
						pending,
						"Dosya başlangıç üst verisi eksik; aktarım reddedildi.",
					);
					return;
				}

				const verification = pending.authorVerificationPromise
					? await pending.authorVerificationPromise
					: await this.verifyIncomingAuthorship(pending.metadata);
				if (this.pendingDownloads.get(transferId) !== pending) {
					return;
				}
				if (
					verification === "invalid" ||
					(verification === "missing" && !allowMissingFileSignature())
				) {
					this.failPendingDownload(
						pending,
						verification === "invalid"
							? "Dosya yazar imzası doğrulanamadı."
							: "Dosya yazar imzası bulunamadı; indirme engellendi.",
					);
					return;
				}

				const signedSha256 = pending.metadata.sha256.trim().toLowerCase();
				const completeSha256 = (sha256 ?? "").trim().toLowerCase();

				if (!signedSha256) {
					this.failPendingDownload(
						pending,
						"Dosya SHA-256 özeti eksik; aktarım reddedildi.",
					);
					return;
				}

				if (completeSha256 && completeSha256 !== signedSha256) {
					this.failPendingDownload(
						pending,
						"Dosya SHA-256 özeti imzalanan başlıkla uyuşmuyor.",
						completeSha256,
					);
					return;
				}

				const chunks = pending.chunks;
				pending.chunks = [];
				const assembledBytes = new Uint8Array(pending.receivedBytes);
				let offset = 0;
				for (let i = 0; i < chunks.length; i += 1) {
					const chunk = chunks[i];
					if (!chunk) {
						continue;
					}
					assembledBytes.set(chunk, offset);
					offset += chunk.byteLength;
					// Release chunk references immediately so GC can reclaim them before hashing and Blob creation.
					chunks[i] = EMPTY_BYTES;
				}
				chunks.length = 0;
				const actualSha256 = (
					await this.cryptoBridge.files.computeSha256(assembledBytes)
				).toLowerCase();
				if (actualSha256 !== signedSha256) {
					this.failPendingDownload(
						pending,
						"Dosya SHA-256 bütünlük doğrulaması başarısız oldu.",
						actualSha256,
					);
					return;
				}

				const mimeType =
					pending.metadata.mimeType ?? "application/octet-stream";
				const blob = createBlobFromBytes(assembledBytes, mimeType);

				this.finishDownload(pending, blob);
				this.emitEvent({
					type: "file.complete",
					transferId,
					blob,
					sha256: signedSha256,
				});
			})
			.catch((error) => {
				this.failPendingDownload(pending, toErrorMessage(error));
			});
	}

	/** Fails every in-flight download and aborts active uploads when the socket closes. */
	public dispose(reason = "Bağlantı kapatıldı."): void {
		for (const controller of this.activeUploads.values()) {
			controller.abort();
		}
		this.activeUploads.clear();
		for (const pending of [...this.pendingDownloads.values()]) {
			this.finishDownload(pending, null, reason);
		}
	}

	private failPendingDownload(
		pending: PendingDownload,
		errorReason: string,
		sha256?: string,
	): void {
		this.finishDownload(pending, null, errorReason);
		this.emitEvent({
			type: "file.complete",
			transferId: pending.transferId,
			blob: null,
			...(sha256 ? { sha256 } : {}),
			errorReason,
		});
	}

	private finishDownload(
		pending: PendingDownload,
		blob: Blob | null,
		errorReason?: string,
	): void {
		if (this.pendingDownloads.get(pending.transferId) !== pending) {
			return;
		}

		this.pendingDownloads.delete(pending.transferId);
		pending.chunks.length = 0;
		clearTimeout(pending.timer);
		if (pending.signal && pending.onAbort) {
			pending.signal.removeEventListener("abort", pending.onAbort);
		}

		if (blob) {
			pending.callbacks?.onProgress?.(100);
			pending.callbacks?.onStatusChange?.("completed");
		} else {
			pending.callbacks?.onStatusChange?.("failed");
			if (errorReason) {
				pending.callbacks?.onProgress?.(0);
			}
		}

		pending.resolve(blob);
	}
}
