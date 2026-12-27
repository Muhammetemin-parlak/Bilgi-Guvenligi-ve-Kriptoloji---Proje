import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FILE_CHUNK_SIZE_BYTES } from "@kripto/protocol";
import { FileStorageService } from "../store/file-storage-service.ts";
import { sha256Hex } from "./test-helpers.ts";

describe("@kripto/server - FileStorageService", () => {
  let tempDir: string;
  let storage: FileStorageService;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), "kripto-storage-test-"));
    storage = new FileStorageService(tempDir, 1024 * 1024); // 1 MiB test limit
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("assembles 64 KiB chunks in order, verifies SHA-256, and reads them back exactly with readChunks", async () => {
    // 150 KiB sample binary payload (2 full 64 KiB chunks + 1 trailing chunk)
    const totalSize = 150 * 1024;
    const originalFile = new Uint8Array(totalSize);
    for (let i = 0; i < totalSize; i++) {
      originalFile[i] = (i * 31) % 256;
    }

    const expectedHash = sha256Hex(originalFile);
    const totalChunks = Math.ceil(totalSize / FILE_CHUNK_SIZE_BYTES);

    await storage.initTransfer({
      transferId: "tr-ok-1",
      fileName: "rapor.pdf",
      mimeType: "application/pdf",
      sizeBytes: totalSize,
      expectedSha256: expectedHash,
    });

    for (let index = 0; index < totalChunks; index++) {
      const start = index * FILE_CHUNK_SIZE_BYTES;
      const end = Math.min(start + FILE_CHUNK_SIZE_BYTES, totalSize);
      await storage.appendChunk("tr-ok-1", index, originalFile.subarray(start, end));
    }

    const record = await storage.finalizeTransfer("tr-ok-1");
    assert.equal(record.transferId, "tr-ok-1");
    assert.equal(record.fileName, "rapor.pdf");
    assert.equal(record.sizeBytes, totalSize);
    assert.equal(record.sha256, expectedHash);
    assert.equal(storage.getFileRecord("tr-ok-1")?.sha256, expectedHash);

    // Stream stored file back via readChunks and verify byte-for-byte equality
    const readParts: Uint8Array[] = [];
    for await (const part of storage.readChunks("tr-ok-1", 32 * 1024)) {
      readParts.push(part);
    }

    const reconstructed = Buffer.concat(readParts);
    assert.equal(reconstructed.byteLength, totalSize);
    assert.deepEqual(new Uint8Array(reconstructed), originalFile);
  });

  it("throws FILE_HASH_MISMATCH and removes the temporary file when the SHA-256 digest does not match", async () => {
    const chunk = new TextEncoder().encode("Bozulmus PDF icerigi");
    const wrongHash = "a".repeat(64);

    await storage.initTransfer({
      transferId: "tr-bad-hash",
      fileName: "bozuk.pdf",
      mimeType: "application/pdf",
      sizeBytes: chunk.byteLength,
      expectedSha256: wrongHash,
    });

    await storage.appendChunk("tr-bad-hash", 0, chunk);

    await assert.rejects(
      () => storage.finalizeTransfer("tr-bad-hash"),
      /FILE_HASH_MISMATCH/,
    );

    assert.equal(storage.getFileRecord("tr-bad-hash"), undefined);
    const leakedPath = path.join(tempDir, "tr-bad-hash_bozuk.pdf");
    await assert.rejects(() => access(leakedPath));
  });

  it("throws when the maximum file size is exceeded or chunk order is invalid", async () => {
    await assert.rejects(
      () =>
        storage.initTransfer({
          transferId: "tr-too-big",
          fileName: "devasa.pdf",
          mimeType: "application/pdf",
          sizeBytes: 2 * 1024 * 1024, // Exceeds 1 MiB test limit
          expectedSha256: "b".repeat(64),
        }),
      /üst sınırı/,
    );

    const sample = new TextEncoder().encode("parca-0");
    await storage.initTransfer({
      transferId: "tr-order",
      fileName: "sirali.pdf",
      mimeType: "application/pdf",
      sizeBytes: sample.byteLength,
      expectedSha256: sha256Hex(sample),
    });

    // Reject chunk index 1 when chunk 0 is expected
    await assert.rejects(
      () => storage.appendChunk("tr-order", 1, sample),
      /Beklenmeyen parça sırası/,
    );
  });

  it("cleanupExpired removes expired files from memory and disk", async () => {
    const content = new TextEncoder().encode("Eski dosya verisi");
    await storage.initTransfer({
      transferId: "tr-expire",
      fileName: "eski.pdf",
      mimeType: "application/pdf",
      sizeBytes: content.byteLength,
      expectedSha256: sha256Hex(content),
    });

    await storage.appendChunk("tr-expire", 0, content);
    const record = await storage.finalizeTransfer("tr-expire");

    // Backdate creation timestamp by 10 seconds
    record.createdAt = new Date(Date.now() - 10_000);

    const expiredIds = await storage.cleanupExpired(5_000);

    assert.deepEqual(expiredIds, ["tr-expire"]);
    assert.equal(storage.getFileRecord("tr-expire"), undefined);
    assert.equal(storage.getUsedStorageBytes(), 0);
    await assert.rejects(() => access(record.filePath));
  });

  it("enforces total storage budget across completed and active uploads", async () => {
    const quotaDir = await mkdtemp(path.join(tmpdir(), "kripto-quota-test-"));
    const quotaStorage = new FileStorageService(quotaDir, 1024, 1500);
    try {
      const fileA = new Uint8Array(900).fill(1);
      await quotaStorage.initTransfer({
        transferId: "q-a",
        fileName: "a.bin",
        mimeType: "application/octet-stream",
        sizeBytes: fileA.byteLength,
        expectedSha256: sha256Hex(fileA),
      });
      assert.equal(quotaStorage.getUsedStorageBytes(), 900);

      // Concurrent upload reserving 700 bytes would push total to 1600 > 1500
      await assert.rejects(
        () =>
          quotaStorage.initTransfer({
            transferId: "q-over",
            fileName: "over.bin",
            mimeType: "application/octet-stream",
            sizeBytes: 700,
            expectedSha256: "b".repeat(64),
          }),
        /toplam depolama kotası/,
      );

      // Fitting upload (600 bytes) brings total to exactly 1500
      const fileB = new Uint8Array(600).fill(2);
      await quotaStorage.initTransfer({
        transferId: "q-b",
        fileName: "b.bin",
        mimeType: "application/octet-stream",
        sizeBytes: fileB.byteLength,
        expectedSha256: sha256Hex(fileB),
      });
      assert.equal(quotaStorage.getUsedStorageBytes(), 1500);

      await quotaStorage.appendChunk("q-a", 0, fileA);
      await quotaStorage.finalizeTransfer("q-a");
      assert.equal(quotaStorage.getUsedStorageBytes(), 1500);

      // Aborting active upload frees its reservation and closes its handle
      await quotaStorage.abortTransfer("q-b");
      assert.equal(quotaStorage.getUsedStorageBytes(), 900);

      // Removing completed file frees its bytes
      await quotaStorage.removeCompleted("q-a");
      assert.equal(quotaStorage.getUsedStorageBytes(), 0);
    } finally {
      await quotaStorage.closeAllActiveHandles();
      await rm(quotaDir, { recursive: true, force: true });
    }
  });

  it("closes open handles on stale active transfer expiry and shutdown", async () => {
    const content = new Uint8Array(64).fill(3);
    await storage.initTransfer({
      transferId: "tr-active-stale",
      fileName: "stale.bin",
      mimeType: "application/octet-stream",
      sizeBytes: content.byteLength,
      expectedSha256: sha256Hex(content),
    });
    await storage.appendChunk("tr-active-stale", 0, content.subarray(0, 16));

    // Expire immediately with negative maxAgeMs so even a brand-new upload is pruned
    const expiredIds = await storage.cleanupExpired(-1);
    assert.deepEqual(expiredIds, ["tr-active-stale"]);
    assert.equal(storage.getUsedStorageBytes(), 0);
    await assert.rejects(() =>
      access(path.join(tempDir, "tr-active-stale_stale.bin")),
    );

    // Calling closeAllActiveHandles twice is safe even when handles are active or absent
    await storage.initTransfer({
      transferId: "tr-shutdown",
      fileName: "shutdown.bin",
      mimeType: "application/octet-stream",
      sizeBytes: 32,
      expectedSha256: "c".repeat(64),
    });
    await storage.closeAllActiveHandles();
    await storage.closeAllActiveHandles();
  });
});
