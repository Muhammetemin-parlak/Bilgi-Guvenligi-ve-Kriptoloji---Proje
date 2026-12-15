import { AesDecryptError } from "@kripto/crypto";
import type { CipherEngine } from "@kripto/crypto";
import {
  FILE_CHUNK_SIZE_BYTES,
  fileCancelSchema,
  fileChunkSchema,
  fileDownloadSchema,
  fileEndSchema,
  fileStartSchema,
} from "@kripto/protocol";
import type {
  AesEngine,
  FileCancelPayload,
  FileChunkPayload,
  FileDownloadPayload,
  FileEndPayload,
  FileStartPayload,
  SecurityMode,
} from "@kripto/protocol";
import { decodeBase64 } from "../core/base64.ts";
import { RelayError } from "../core/relay-engine.ts";
import type { RelayEngine } from "../core/relay-engine.ts";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { FileStorageService } from "../store/file-storage-service.ts";
import type { Session } from "../store/session.ts";
import type { RequestContext } from "../transport/request-context.ts";

export const FILE_ROUTES = {
  start: "file.start",
  chunk: "file.chunk",
  end: "file.end",
  download: "file.download",
  cancel: "file.cancel",
} as const;

const IV_BYTES = 16;

/** Bir aktarımın sunucudaki durumu (FileStorageService yalnızca baytları ve özeti tutar). */
interface TransferInfo {
  transferId: string;
  roomId: string | null;
  senderId: string;
  senderName: string;
  to: string | null;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  fileName: string;
  mimeType: string;
  description?: string;
  sizeBytes: number;
  totalChunks: number;
  sha256: string;
  timestamp: number;
  receivedChunks: number;
  receivedBytes: number;
}

export interface FileControllerDeps {
  fileStorage: FileStorageService;
  cipherEngine: CipherEngine;
  relayEngine: RelayEngine;
  logger: ServerLogger;
}

/**
 * Parçalı dosya aktarımı denetleyicisi (sınıf diyagramındaki `FileController`).
 *
 * Yükleme:  file.start -> file.chunk (0..N-1, sırayla) -> file.end (SHA-256 doğrulanır, alıcıya file.available)
 * İndirme:  file.download -> sunucu file.start / file.chunk / file.end push'larını akıtır
 *
 * SECURE modda her dilim gönderenin anahtarıyla çözülüp diske DÜZ yazılır (özet doğrulaması için),
 * indirirken alıcının anahtarı ve yeni IV ile yeniden şifrelenir.
 */
export class FileController {
  private readonly fileStorage: FileStorageService;
  private readonly cipherEngine: CipherEngine;
  private readonly relayEngine: RelayEngine;
  private readonly logger: ServerLogger;
  private readonly active = new Map<string, TransferInfo>();
  private readonly completed = new Map<string, TransferInfo>();

  constructor(deps: FileControllerDeps) {
    this.fileStorage = deps.fileStorage;
    this.cipherEngine = deps.cipherEngine;
    this.relayEngine = deps.relayEngine;
    this.logger = deps.logger;
  }

  /** Dosya transfer rotalarını router'a kaydeder. ServerApp.registerRoutes() içinden çağrılır. */
  public register(router: MessageRouter): void {
    router.register(FILE_ROUTES.start, fileStartSchema, (ctx, data) => this.handleStart(ctx, data));
    router.register(FILE_ROUTES.chunk, fileChunkSchema, (ctx, data) => this.handleChunk(ctx, data));
    router.register(FILE_ROUTES.end, fileEndSchema, (ctx, data) => this.handleEnd(ctx, data));
    router.register(FILE_ROUTES.download, fileDownloadSchema, (ctx, data) => this.handleDownload(ctx, data));
    router.register(FILE_ROUTES.cancel, fileCancelSchema, (ctx, data) => this.handleCancel(ctx, data));
  }

  public async handleStart(ctx: RequestContext, data: FileStartPayload): Promise<void> {
    await this.guard(ctx, async () => {
      const session = ctx.session;
      const roomId = data.roomId ?? null;

      if (roomId) {
        this.relayEngine.assertRoomTransferAllowed(session, roomId, data.mode);
      } else {
        this.assertReady(session, data.mode);
      }

      if (this.active.has(data.transferId) || this.completed.has(data.transferId)) {
        throw new RelayError("INVALID_PAYLOAD", `transferId zaten kullanımda: ${data.transferId}`);
      }
      const expectedChunks = Math.ceil(data.sizeBytes / FILE_CHUNK_SIZE_BYTES);
      if (data.totalChunks !== expectedChunks) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          `totalChunks (${data.totalChunks}) ${data.sizeBytes} bayt için ${expectedChunks} olmalıdır.`,
        );
      }
      if (!roomId) {
        // Düz modda alıcı baştan uygun değilse (yok, farklı modda...) boşuna yükleme yaptırma.
        this.relayEngine.findRecipients(session, data.to);
      }

      try {
        await this.fileStorage.initTransfer({
          transferId: data.transferId,
          fileName: data.fileName,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          totalChunks: data.totalChunks,
          expectedSha256: data.sha256,
        });
      } catch (error) {
        throw new RelayError("INVALID_PAYLOAD", error instanceof Error ? error.message : "Transfer başlatılamadı.");
      }

      this.active.set(data.transferId, {
        transferId: data.transferId,
        roomId,
        senderId: ctx.clientId,
        senderName: session.name,
        to: data.to ?? null,
        mode: data.mode,
        aesEngine: data.aesEngine,
        fileName: data.fileName,
        mimeType: data.mimeType,
        ...(data.description ? { description: data.description } : {}),
        sizeBytes: data.sizeBytes,
        totalChunks: data.totalChunks,
        sha256: data.sha256.toLowerCase(),
        timestamp: Date.now(),
        receivedChunks: 0,
        receivedBytes: 0,
      });
      ctx.replyOk({ accepted: true });
    });
  }

  public async handleChunk(ctx: RequestContext, data: FileChunkPayload): Promise<void> {
    await this.guard(ctx, async () => {
      const transfer = this.requireOwnTransfer(ctx, data.transferId);
      if (transfer.roomId) {
        if (
          transfer.mode === "SECURE" &&
          (ctx.session.aesKey === null || ctx.session.aesKey.byteLength !== 16)
        ) {
          throw new RelayError(
            "HANDSHAKE_REQUIRED",
            "SECURE modda önce anahtar değişimi tamamlanmalıdır.",
          );
        }
      } else {
        this.assertReady(ctx.session, transfer.mode);
      }

      if (data.chunkIndex !== transfer.receivedChunks || data.chunkIndex >= transfer.totalChunks) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          `Beklenmeyen parça sırası. Beklenen=${transfer.receivedChunks}, Gelen=${data.chunkIndex}`,
        );
      }

      const plain = this.readChunk(ctx.session, transfer.mode, data);
      if (plain.length === 0 || plain.length > FILE_CHUNK_SIZE_BYTES) {
        throw new RelayError("INVALID_PAYLOAD", `Parça boyutu 1..${FILE_CHUNK_SIZE_BYTES} bayt olmalıdır.`);
      }
      if (transfer.receivedBytes + plain.length > transfer.sizeBytes) {
        throw new RelayError("INVALID_PAYLOAD", "Parçalar bildirilen dosya boyutunu aşıyor.");
      }

      try {
        await this.fileStorage.appendChunk(transfer.transferId, data.chunkIndex, plain);
      } catch (error) {
        throw new RelayError("INVALID_PAYLOAD", error instanceof Error ? error.message : "Parça yazılamadı.");
      }
      transfer.receivedChunks += 1;
      transfer.receivedBytes += plain.length;
      ctx.replyOk({ chunkIndex: data.chunkIndex, received: true });
    });
  }

  public async handleEnd(ctx: RequestContext, data: FileEndPayload): Promise<void> {
    await this.guard(ctx, async () => {
      const transfer = this.requireOwnTransfer(ctx, data.transferId);

      if (transfer.receivedChunks !== transfer.totalChunks || transfer.receivedBytes !== transfer.sizeBytes) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          `Dosya eksik: ${transfer.receivedChunks}/${transfer.totalChunks} dilim, ${transfer.receivedBytes}/${transfer.sizeBytes} bayt.`,
        );
      }

      let record;
      try {
        record = await this.fileStorage.finalizeTransfer(transfer.transferId);
      } catch (error) {
        this.active.delete(transfer.transferId); // özet tutmayan aktarım silinir, depolama da dosyayı kaldırır
        if (error instanceof Error && error.message === "FILE_HASH_MISMATCH") {
          throw new RelayError("FILE_HASH_MISMATCH", "Dosyanın SHA-256 özeti bildirilenle uyuşmuyor.");
        }
        throw error;
      }

      this.active.delete(transfer.transferId);
      this.completed.set(transfer.transferId, transfer);
      this.logger.logFileSaved(record.transferId, record.fileName, record.sizeBytes, record.sha256);

      await this.relayEngine.notifyFileReady(ctx.session, transfer);
      ctx.replyOk({ verified: true });
    });
  }

  public async handleDownload(ctx: RequestContext, data: FileDownloadPayload): Promise<void> {
    await this.guard(ctx, async () => {
      const transfer = this.completed.get(data.transferId);
      const requester = ctx.session;
      const allowed =
        transfer !== undefined &&
        (transfer.roomId
          ? this.relayEngine.canAccessRoomTransfer(requester.clientId, transfer.roomId)
          : requester.clientId !== transfer.senderId &&
            (transfer.to === null || transfer.to === requester.clientId));
      if (transfer === undefined || !allowed) {
        // Başkasına ait dosyanın varlığı sızdırılmasın: ikisi de aynı hatayı verir.
        throw new RelayError("TARGET_NOT_FOUND", `İndirilebilir dosya bulunamadı: ${data.transferId}`);
      }

      await this.relayEngine.streamFileToClient(
        requester,
        transfer,
        this.fileStorage.readChunks(transfer.transferId, FILE_CHUNK_SIZE_BYTES),
      );
      ctx.replyOk({ complete: true });
    });
  }

  public async handleCancel(ctx: RequestContext, data: FileCancelPayload): Promise<void> {
    await this.guard(ctx, async () => {
      const transfer = this.active.get(data.transferId);
      if (transfer && transfer.senderId === ctx.clientId) {
        this.active.delete(data.transferId);
        await this.fileStorage.abortTransfer(data.transferId);
      }
      ctx.replyOk({ cancelled: true });
    });
  }

  /** Oturum bu moddaysa ve (SECURE ise) anahtarı kuruluysa geçer. */
  private assertReady(session: Session, mode: SecurityMode): void {
    if (session.mode !== mode) {
      throw new RelayError("MODE_MISMATCH", `Dosya modu (${mode}) oturum modu (${session.mode}) ile uyuşmuyor.`);
    }
    if (!session.isReady()) {
      throw new RelayError("HANDSHAKE_REQUIRED", "SECURE modda önce anahtar değişimi tamamlanmalıdır.");
    }
  }

  private requireOwnTransfer(ctx: RequestContext, transferId: string): TransferInfo {
    const transfer = this.active.get(transferId);
    if (transfer === undefined || transfer.senderId !== ctx.clientId) {
      throw new RelayError("INVALID_PAYLOAD", `Aktif dosya transferi bulunamadı: ${transferId}`);
    }
    return transfer;
  }

  /** Dilimin düz baytlarını verir: SECURE'de gönderenin anahtarıyla çözer, INSECURE'de Base64'ü açar. */
  private readChunk(session: Session, mode: SecurityMode, data: FileChunkPayload): Uint8Array {
    const body = decodeBase64(data.payload);
    if (body === null) {
      throw new RelayError("INVALID_PAYLOAD", "payload geçerli bir Base64 değil.");
    }
    if (mode === "INSECURE") {
      if (data.iv !== null) {
        throw new RelayError("INVALID_PAYLOAD", "INSECURE modda iv null olmalıdır.");
      }
      return body;
    }

    const iv = data.iv === null ? null : decodeBase64(data.iv);
    if (iv === null || iv.length !== IV_BYTES || session.aesKey === null) {
      throw new RelayError("INVALID_PAYLOAD", "iv (16 bayt) geçerli Base64 olmalıdır.");
    }
    try {
      return this.cipherEngine.decrypt(body, session.aesKey, iv);
    } catch (error) {
      if (error instanceof AesDecryptError) {
        throw new RelayError("DECRYPT_FAILED", "Dosya dilimi gönderenin anahtarıyla çözülemedi.");
      }
      throw error;
    }
  }

  /** RelayError -> protokol hata kodu; beklenmeyen hatalar router'a bırakılır. */
  private async guard(ctx: RequestContext, action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      if (error instanceof RelayError) {
        ctx.replyError(error.code, error.message);
        return;
      }
      throw error;
    }
  }
}
