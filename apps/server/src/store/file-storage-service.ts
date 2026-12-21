import { createHash } from "node:crypto";
import { mkdir, open, readdir, rm, unlink } from "node:fs/promises";
import path from "node:path";
import { FILE_CHUNK_SIZE_BYTES } from "@kripto/protocol";
import { DEFAULT_MAX_FILE_BYTES } from "../core/config.ts";

const SAFE_TRANSFER_ID_PATTERN = /^[a-zA-Z0-9._-]+$/;

export interface StoredFileRecord {
  transferId: string;
  fileName: string;
  mimeType: string;
  filePath: string;
  sizeBytes: number;
  sha256: string;
  createdAt: Date;
}

interface ActiveTransfer {
  transferId: string;
  fileName: string;
  mimeType: string;
  tempPath: string;
  expectedSha256: string;
  receivedChunks: number;
  writtenBytes: number;
  lastActivityAt: number;
  hash: ReturnType<typeof createHash>;
}

function assertSafeTransferId(transferId: string): string {
  if (
    !SAFE_TRANSFER_ID_PATTERN.test(transferId) ||
    transferId === "." ||
    transferId === ".." ||
    transferId.includes("..")
  ) {
    throw new Error(`Geçersiz transferId: ${transferId}`);
  }
  return transferId;
}

export class FileStorageService {
  private readonly storageDir: string;
  private readonly maxFileBytes: number;
  private readonly activeTransfers = new Map<string, ActiveTransfer>();
  private readonly completedFiles = new Map<string, StoredFileRecord>();

  constructor(
    storageDir = path.resolve("storage/files"),
    maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  ) {
    this.storageDir = path.resolve(storageDir);
    this.maxFileBytes = maxFileBytes;
  }

  /** Creates the storage directory and removes any orphaned untracked files from previous runs. */
  public async init(): Promise<void> {
    await this.ensureDir();
    const trackedPaths = new Set<string>();
    for (const active of this.activeTransfers.values()) {
      trackedPaths.add(path.resolve(active.tempPath));
    }
    for (const record of this.completedFiles.values()) {
      trackedPaths.add(path.resolve(record.filePath));
    }

    const entries = await readdir(this.storageDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      const fullPath = path.resolve(this.storageDir, entry.name);
      if (!trackedPaths.has(fullPath)) {
        await rm(fullPath, { force: true }).catch(() => undefined);
      }
    }
  }

  public async initTransfer(params: {
    transferId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    expectedSha256: string;
  }): Promise<void> {
    if (params.sizeBytes > this.maxFileBytes) {
      throw new Error(
        `Dosya boyutu üst sınırı (${this.maxFileBytes} bayt) aşıldı.`,
      );
    }

    const safeTransferId = assertSafeTransferId(params.transferId);
    await this.ensureDir();
    const tempPath = this.resolveSafeFilePath(safeTransferId, params.fileName);

    const handle = await open(tempPath, "w");
    await handle.close();

    this.activeTransfers.set(safeTransferId, {
      transferId: safeTransferId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      tempPath,
      expectedSha256: params.expectedSha256.toLowerCase(),
      receivedChunks: 0,
      writtenBytes: 0,
      lastActivityAt: Date.now(),
      hash: createHash("sha256"),
    });
  }

  public async appendChunk(
    transferId: string,
    chunkIndex: number,
    plainChunk: Uint8Array,
  ): Promise<void> {
    const transfer = this.activeTransfers.get(transferId);
    if (!transfer) {
      throw new Error(`Aktif dosya transferi bulunamadı: ${transferId}`);
    }
    if (chunkIndex !== transfer.receivedChunks) {
      throw new Error(
        `Beklenmeyen parça sırası. Beklenen=${transfer.receivedChunks}, Gelen=${chunkIndex}`,
      );
    }
    if (transfer.writtenBytes + plainChunk.byteLength > this.maxFileBytes) {
      throw new Error(
        `Dosya boyutu üst sınırı (${this.maxFileBytes} bayt) aşıldı.`,
      );
    }

    const handle = await open(transfer.tempPath, "a");
    try {
      await handle.write(plainChunk);
    } finally {
      await handle.close();
    }

    transfer.hash.update(plainChunk);
    transfer.receivedChunks += 1;
    transfer.writtenBytes += plainChunk.byteLength;
    transfer.lastActivityAt = Date.now();
  }

  public async finalizeTransfer(transferId: string): Promise<StoredFileRecord> {
    const transfer = this.activeTransfers.get(transferId);
    if (!transfer) {
      throw new Error(`Aktif dosya transferi bulunamadı: ${transferId}`);
    }

    this.activeTransfers.delete(transferId);
    const actualSha256 = transfer.hash.digest("hex").toLowerCase();

    if (actualSha256 !== transfer.expectedSha256) {
      await unlink(transfer.tempPath).catch(() => undefined);
      throw new Error("FILE_HASH_MISMATCH");
    }

    const record: StoredFileRecord = {
      transferId: transfer.transferId,
      fileName: transfer.fileName,
      mimeType: transfer.mimeType,
      filePath: transfer.tempPath,
      sizeBytes: transfer.writtenBytes,
      sha256: actualSha256,
      createdAt: new Date(),
    };

    this.completedFiles.set(transferId, record);
    return record;
  }

  public getFileRecord(transferId: string): StoredFileRecord | undefined {
    return this.completedFiles.get(transferId);
  }

  public async abortTransfer(transferId: string): Promise<void> {
    const active = this.activeTransfers.get(transferId);
    if (!active) {
      return;
    }
    this.activeTransfers.delete(transferId);
    await rm(active.tempPath, { force: true }).catch(() => undefined);
  }

  public async removeCompleted(transferId: string): Promise<void> {
    const record = this.completedFiles.get(transferId);
    if (!record) {
      return;
    }
    this.completedFiles.delete(transferId);
    await rm(record.filePath, { force: true }).catch(() => undefined);
  }

  public async *readChunks(
    transferId: string,
    chunkSize = FILE_CHUNK_SIZE_BYTES,
  ): AsyncGenerator<Uint8Array> {
    const record = this.completedFiles.get(transferId);
    if (!record) {
      throw new Error(`Kayıtlı dosya bulunamadı: ${transferId}`);
    }

    const handle = await open(record.filePath, "r");
    try {
      const buffer = Buffer.allocUnsafe(chunkSize);
      while (true) {
        const { bytesRead } = await handle.read(buffer, 0, chunkSize, null);
        if (bytesRead === 0) {
          break;
        }
        yield new Uint8Array(buffer.subarray(0, bytesRead));
      }
    } finally {
      await handle.close();
    }
  }

  /**
   * Removes both expired completed files and stale abandoned active transfers,
   * returning all pruned transfer IDs so controllers stay in sync.
   */
  public async cleanupExpired(maxAgeMs: number): Promise<string[]> {
    const now = Date.now();
    const expiredIds: string[] = [];

    for (const [transferId, record] of this.completedFiles.entries()) {
      if (now - record.createdAt.getTime() > maxAgeMs) {
        this.completedFiles.delete(transferId);
        expiredIds.push(transferId);
        await rm(record.filePath, { force: true }).catch(() => undefined);
      }
    }

    for (const [transferId, active] of this.activeTransfers.entries()) {
      if (now - active.lastActivityAt > maxAgeMs) {
        this.activeTransfers.delete(transferId);
        expiredIds.push(transferId);
        await rm(active.tempPath, { force: true }).catch(() => undefined);
      }
    }

    return expiredIds;
  }

  private async ensureDir(): Promise<void> {
    await mkdir(this.storageDir, { recursive: true });
  }

  private resolveSafeFilePath(safeTransferId: string, fileName: string): string {
    const safeName =
      path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_") || "file";
    const resolved = path.resolve(
      this.storageDir,
      `${safeTransferId}_${safeName}`,
    );
    const dirPrefix = this.storageDir.endsWith(path.sep)
      ? this.storageDir
      : `${this.storageDir}${path.sep}`;
    if (!resolved.startsWith(dirPrefix)) {
      throw new Error("Geçersiz dosya yolu.");
    }
    return resolved;
  }
}
