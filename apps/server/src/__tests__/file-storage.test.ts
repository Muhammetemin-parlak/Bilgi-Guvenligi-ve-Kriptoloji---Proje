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

    await storage.cleanupExpired(5_000);

    assert.equal(storage.getFileRecord("tr-expire"), undefined);
    await assert.rejects(() => access(record.filePath));
  });
});
