import { createHash } from "node:crypto";
import { mkdir, open, rm, unlink } from "node:fs/promises";
import path from "node:path";
import { FILE_CHUNK_SIZE_BYTES } from "@kripto/protocol";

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
  expectedSizeBytes: number;
  expectedTotalChunks: number;
  expectedSha256: string;
  receivedChunks: number;
  writtenBytes: number;
  hash: ReturnType<typeof createHash>;
}

export class FileStorageService {
  private readonly storageDir: string;
  private readonly maxFileBytes: number;
  private readonly activeTransfers = new Map<string, ActiveTransfer>();
  private readonly completedFiles = new Map<string, StoredFileRecord>();

  constructor(storageDir = path.resolve("storage/files"), maxFileBytes = 25 * 1024 * 1024) {
    this.storageDir = storageDir;
    this.maxFileBytes = maxFileBytes;
  }

  public async init(): Promise<void> {
    await mkdir(this.storageDir, { recursive: true });
  }

  public async initTransfer(params: {
    transferId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    totalChunks: number;
    expectedSha256: string;
  }): Promise<void> {
    if (params.sizeBytes > this.maxFileBytes) {
      throw new Error(`Dosya boyutu üst sınırı (${this.maxFileBytes} bayt) aşıldı.`);
    }

    await this.init();
    const safeName = path.basename(params.fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const tempPath = path.join(this.storageDir, `${params.transferId}_${safeName}`);

    // Dosyayı sıfırdan oluştur
    const handle = await open(tempPath, "w");
    await handle.close();

    this.activeTransfers.set(params.transferId, {
      transferId: params.transferId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      tempPath,
      expectedSizeBytes: params.sizeBytes,
      expectedTotalChunks: params.totalChunks,
      expectedSha256: params.expectedSha256.toLowerCase(),
      receivedChunks: 0,
      writtenBytes: 0,
      hash: createHash("sha256"),
    });
  }

  public async appendChunk(
    transferId: string,
    chunkIndex: number,
    plainChunk: Uint8Array
  ): Promise<void> {
    const transfer = this.activeTransfers.get(transferId);
    if (!transfer) {
      throw new Error(`Aktif dosya transferi bulunamadı: ${transferId}`);
    }
    if (chunkIndex !== transfer.receivedChunks) {
      throw new Error(
        `Beklenmeyen parça sırası. Beklenen=${transfer.receivedChunks}, Gelen=${chunkIndex}`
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

  public async *readChunks(
    transferId: string,
    chunkSize = FILE_CHUNK_SIZE_BYTES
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

  public async cleanupExpired(maxAgeMs: number): Promise<void> {
    const now = Date.now();
    for (const [transferId, record] of this.completedFiles.entries()) {
      if (now - record.createdAt.getTime() > maxAgeMs) {
        this.completedFiles.delete(transferId);
        await rm(record.filePath, { force: true }).catch(() => undefined);
      }
    }
  }
}