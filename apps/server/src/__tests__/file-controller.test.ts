import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { WebSocket } from "ws";
import { CipherEngine } from "@kripto/crypto";
import type { AesEngineMode } from "@kripto/crypto";
import { FILE_CHUNK_SIZE_BYTES, PROTOCOL_VERSION } from "@kripto/protocol";
import { FILE_ROUTES, FileController } from "../controllers/file-controller.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";

interface Push {
  socket: WebSocket;
  type: string;
  data: any;
}
interface Res {
  re: string;
  ok: boolean;
  data?: any;
  error?: PacketError;
}

class QuietLogger extends ServerLogger {
  public saved: string[] = [];
  override logFileSaved(transferId: string): void {
    this.saved.push(transferId);
  }
  override logRelayTraffic(): void {}
  override logError(): void {}
}

const keyOf = (seed: number) => new Uint8Array(16).map((_, i) => (seed * 29 + i * 5) & 0xff);
const KEYS: Record<string, Uint8Array> = { a: keyOf(1), b: keyOf(2), c: keyOf(3) };
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Deterministik, PDF benzeri sahte dosya içeriği. */
function makeFile(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let x = 123456789;
  for (let i = 0; i < size; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    bytes[i] = x >>> 16;
  }
  return bytes;
}
const splitChunks = (file: Uint8Array) => {
  const out: Uint8Array[] = [];
  for (let i = 0; i < file.length; i += FILE_CHUNK_SIZE_BYTES) out.push(file.subarray(i, i + FILE_CHUNK_SIZE_BYTES));
  return out;
};

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
});

async function setup(engineMode: AesEngineMode = "MANUAL") {
  const dir = await mkdtemp(path.join(tmpdir(), "kripto-file-test-"));
  tempDirs.push(dir);

  const pushes: Push[] = [];
  const responses: Res[] = [];
  const sender: PacketSender = {
    sendRes(_s, re, ok, data, error) {
      responses.push({ re, ok, data, error });
    },
    sendPush(socket, type, data) {
      pushes.push({ socket, type, data });
    },
  };
  const sessionStore = new SessionStore();
  const logger = new QuietLogger();
  const cipher = new CipherEngine(engineMode);
  const sockets: Record<string, WebSocket> = {};
  for (const id of ["a", "b", "c"]) {
    sockets[id] = { readyState: 1 } as unknown as WebSocket;
    sessionStore.upsert(id, `Kisi-${id}`, sockets[id] as WebSocket);
  }
  const relay = new RelayEngine({ sessionStore, cipherEngine: cipher, sender, logger });
  const storage = new FileStorageService(dir);
  const controller = new FileController({ fileStorage: storage, cipherEngine: cipher, relayEngine: relay, logger });
  const router = new MessageRouter(sessionStore, logger);
  controller.register(router);

  let counter = 0;
  const send = async (from: string, type: string, data: unknown) => {
    const raw = Buffer.from(
      JSON.stringify({ v: PROTOCOL_VERSION, kind: "req", id: `r${++counter}`, type, ts: Date.now(), data }),
      "utf8"
    );
    await router.dispatch(sockets[from] as WebSocket, from, raw, sender);
    return responses[responses.length - 1] as Res;
  };
  const makeSecure = (id: string) => sessionStore.setSecurityContext(id, "SECURE", "ECDH", KEYS[id] as Uint8Array);
  const pushesTo = (id: string, type?: string) =>
    pushes.filter((p) => p.socket === sockets[id] && (type === undefined || p.type === type));

  /** Gönderen istemcinin tüm yükleme akışı; her adımın yanıtlarını döner. */
  const upload = async (
    from: string,
    transferId: string,
    file: Uint8Array,
    opts: { to?: string | null; mode?: "INSECURE" | "SECURE"; sha?: string } = {}
  ) => {
    const mode = opts.mode ?? "INSECURE";
    const chunks = splitChunks(file);
    const start = await send(from, FILE_ROUTES.start, {
      transferId,
      to: opts.to === undefined ? "b" : opts.to,
      fileName: "rapor.pdf",
      mimeType: "application/pdf",
      sizeBytes: file.length,
      totalChunks: chunks.length,
      sha256: opts.sha ?? sha256(file),
      mode,
    });
    if (!start.ok) return { start, chunkResponses: [] as Res[], end: undefined };
    const chunkResponses: Res[] = [];
    for (const [index, chunk] of chunks.entries()) {
      let iv: string | null = null;
      let payload = encodeBase64(chunk);
      if (mode === "SECURE") {
        const ivBytes = new Uint8Array(16).fill(index + 1);
        iv = encodeBase64(ivBytes);
        payload = encodeBase64(await cipher.encrypt(chunk, KEYS[from] as Uint8Array, ivBytes));
      }
      chunkResponses.push(await send(from, FILE_ROUTES.chunk, { transferId, chunkIndex: index, iv, payload }));
    }
    const end = await send(from, FILE_ROUTES.end, { transferId });
    return { start, chunkResponses, end };
  };

  /** Alıcı istemcinin indirdiği dilimleri çözüp birleştirir. */
  const collectDownload = async (id: string, transferId: string) => {
    const key = KEYS[id] as Uint8Array;
    const parts: Uint8Array[] = [];
    const ivs: string[] = [];
    const chunkPushes = pushesTo(id, "file.chunk").filter((p) => p.data.transferId === transferId);
    for (const p of chunkPushes) {
      const body = decodeBase64(p.data.payload) as Uint8Array;
      if (p.data.iv === null) {
        parts.push(body);
      } else {
        ivs.push(p.data.iv);
        parts.push(await cipher.decrypt(body, key, decodeBase64(p.data.iv) as Uint8Array));
      }
    }
    return { file: Buffer.concat(parts), ivs, chunkPushes };
  };

  return { storage, pushes, responses, sockets, sessionStore, logger, cipher, send, makeSecure, pushesTo, upload, collectDownload };
}

describe("FileController — INSECURE mode end-to-end", () => {
  it("upload, digest verification, file.available, and download reproduce the exact file bytes", async () => {
    const env = await setup();
    const file = makeFile(150_000); // 3 dilim
    const { start, chunkResponses, end } = await env.upload("a", "f-1", file);

    assert.deepEqual(start.data, { accepted: true });
    assert.deepEqual(chunkResponses.map((r) => r.data), [
      { chunkIndex: 0, received: true },
      { chunkIndex: 1, received: true },
      { chunkIndex: 2, received: true },
    ]);
    assert.deepEqual(end?.data, { verified: true });
    assert.deepEqual(env.logger.saved, ["f-1"]);

    const available = env.pushesTo("b", "file.available")[0] as Push;
    assert.deepEqual(available.data, {
      transferId: "f-1", from: "a", fromName: "Kisi-a", fileName: "rapor.pdf",
      sizeBytes: 150_000, sha256: sha256(file), mode: "INSECURE",
    });
    assert.equal(env.pushesTo("c", "file.available").length, 0);

    const dl = await env.send("b", FILE_ROUTES.download, { transferId: "f-1" });
    assert.deepEqual(dl.data, { complete: true });
    const types = env.pushesTo("b").map((p) => p.type).filter((t) => t.startsWith("file.") && t !== "file.available");
    assert.deepEqual(types, ["file.start", "file.chunk", "file.chunk", "file.chunk", "file.end"]);

    const { file: downloaded } = await env.collectDownload("b", "f-1");
    assert.equal(sha256(downloaded), sha256(file));
    assert.equal(downloaded.length, file.length);
  });

  it("broadcasts file announcements to everyone except the sender when `to` is empty", async () => {
    const env = await setup();
    const { end } = await env.upload("a", "f-2", makeFile(1000), { to: null });
    assert.equal(end?.ok, true);
    assert.equal(env.pushesTo("b", "file.available").length, 1);
    assert.equal(env.pushesTo("c", "file.available").length, 1);
    assert.equal((await env.send("c", FILE_ROUTES.download, { transferId: "f-2" })).ok, true);
  });
});

for (const engineMode of ["MANUAL", "LIBRARY"] as AesEngineMode[]) {
  describe(`FileController — SECURE mode (${engineMode} AES)`, () => {
    it("decrypts chunks with the sender's key and sends them to the recipient with their key and a new IV per chunk", async () => {
      const env = await setup(engineMode);
      env.makeSecure("a");
      env.makeSecure("b");
      const file = makeFile(140_000); // 3 dilim
      const { end } = await env.upload("a", "f-3", file, { mode: "SECURE" });
      assert.deepEqual(end?.data, { verified: true });
      assert.equal(sha256(await readStored(env.storage, "f-3")), sha256(file));

      const dl = await env.send("b", FILE_ROUTES.download, { transferId: "f-3" });
      assert.deepEqual(dl.data, { complete: true });
      const { file: downloaded, ivs, chunkPushes } = await env.collectDownload("b", "f-3");
      assert.equal(sha256(downloaded), sha256(file));
      assert.equal(new Set(ivs).size, 3, "her dilim farklı IV ile şifrelenmeli");
      assert.equal(chunkPushes[0]?.data.mode === undefined, true);

      // Gönderenin yükleme şifreli metni ile alıcıya giden aynı olmamalı.
      const senderCipher0 = encodeBase64(
        await env.cipher.encrypt(file.subarray(0, FILE_CHUNK_SIZE_BYTES), KEYS.a as Uint8Array, new Uint8Array(16).fill(1))
      );
      assert.notEqual(chunkPushes[0]?.data.payload, senderCipher0);
    });
  });
}

/** Sunucunun diske yazdığı düz dosyayı okur (özet doğrulaması için). */
async function readStored(storage: FileStorageService, transferId: string): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const chunk of storage.readChunks(transferId)) parts.push(chunk);
  return Buffer.concat(parts);
}

describe("FileController — error cases", () => {
  it("wrong SHA-256: file.end returns FILE_HASH_MISMATCH and the file is neither saved nor downloadable", async () => {
    const env = await setup();
    const { end } = await env.upload("a", "f-4", makeFile(2000), { sha: "0".repeat(64) });
    assert.equal(end?.error?.code, "FILE_HASH_MISMATCH");
    assert.equal(env.pushesTo("b", "file.available").length, 0);
    assert.equal(env.storage.getFileRecord("f-4"), undefined);
    const dl = await env.send("b", FILE_ROUTES.download, { transferId: "f-4" });
    assert.equal(dl.error?.code, "TARGET_NOT_FOUND");
  });

  it("returns INVALID_PAYLOAD when totalChunks does not match the size and rejects oversized files", async () => {
    const env = await setup();
    const bad = await env.send("a", FILE_ROUTES.start, {
      transferId: "f-5", to: "b", fileName: "x.pdf", mimeType: "application/pdf",
      sizeBytes: 150_000, totalChunks: 2, sha256: "a".repeat(64), mode: "INSECURE",
    });
    assert.equal(bad.error?.code, "INVALID_PAYLOAD");

    const huge = 26 * 1024 * 1024;
    const tooBig = await env.send("a", FILE_ROUTES.start, {
      transferId: "f-6", to: "b", fileName: "x.pdf", mimeType: "application/pdf",
      sizeBytes: huge, totalChunks: Math.ceil(huge / FILE_CHUNK_SIZE_BYTES), sha256: "a".repeat(64), mode: "INSECURE",
    });
    assert.equal(tooBig.error?.code, "INVALID_PAYLOAD");
  });

  it("file.end returns INVALID_PAYLOAD for out-of-order or missing chunks", async () => {
    const env = await setup();
    const file = makeFile(150_000);
    const chunks = splitChunks(file);
    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-7", to: "b", fileName: "x.pdf", mimeType: "application/pdf",
      sizeBytes: file.length, totalChunks: chunks.length, sha256: sha256(file), mode: "INSECURE",
    });
    const outOfOrder = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-7", chunkIndex: 1, iv: null, payload: encodeBase64(chunks[1] as Uint8Array),
    });
    assert.equal(outOfOrder.error?.code, "INVALID_PAYLOAD");

    await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-7", chunkIndex: 0, iv: null, payload: encodeBase64(chunks[0] as Uint8Array),
    });
    const early = await env.send("a", FILE_ROUTES.end, { transferId: "f-7" });
    assert.equal(early.error?.code, "INVALID_PAYLOAD");
  });

  it("rejects chunks added to another user's transfer and unknown transferIds", async () => {
    const env = await setup();
    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-8", to: "b", fileName: "x.pdf", mimeType: "application/pdf",
      sizeBytes: 10, totalChunks: 1, sha256: "a".repeat(64), mode: "INSECURE",
    });
    const hijack = await env.send("c", FILE_ROUTES.chunk, {
      transferId: "f-8", chunkIndex: 0, iv: null, payload: encodeBase64(new Uint8Array(10)),
    });
    assert.equal(hijack.error?.code, "INVALID_PAYLOAD");
    const unknown = await env.send("a", FILE_ROUTES.end, { transferId: "yok" });
    assert.equal(unknown.error?.code, "INVALID_PAYLOAD");
  });

  it("does not allow the same transferId to be started twice", async () => {
    const env = await setup();
    const first = await env.upload("a", "f-9", makeFile(100));
    assert.equal(first.end?.ok, true);
    const again = await env.upload("a", "f-9", makeFile(100));
    assert.equal(again.start.error?.code, "INVALID_PAYLOAD");
  });

  it("download authorization: only the recipient can download; the sender and third parties receive TARGET_NOT_FOUND", async () => {
    const env = await setup();
    await env.upload("a", "f-10", makeFile(500), { to: "b" });
    assert.equal((await env.send("c", FILE_ROUTES.download, { transferId: "f-10" })).error?.code, "TARGET_NOT_FOUND");
    assert.equal((await env.send("a", FILE_ROUTES.download, { transferId: "f-10" })).error?.code, "TARGET_NOT_FOUND");
    assert.equal((await env.send("b", FILE_ROUTES.download, { transferId: "yok" })).error?.code, "TARGET_NOT_FOUND");
    assert.equal(env.pushesTo("c", "file.chunk").length, 0);
    assert.equal((await env.send("b", FILE_ROUTES.download, { transferId: "f-10" })).ok, true);
  });

  it("file.start returns TARGET_NOT_FOUND and does not start a transfer when the recipient is missing", async () => {
    const env = await setup();
    const res = await env.upload("a", "f-11", makeFile(100), { to: "yok" });
    assert.equal(res.start.error?.code, "TARGET_NOT_FOUND");
    assert.equal(env.storage.getFileRecord("f-11"), undefined);
  });

  it("rejects mode mismatches and SECURE sessions without keys", async () => {
    const env = await setup();
    const wrongMode = await env.upload("a", "f-12", makeFile(100), { mode: "SECURE" });
    assert.equal(wrongMode.start.error?.code, "MODE_MISMATCH");

    env.sessionStore.setSecurityContext("a", "SECURE", null, null);
    const noKey = await env.upload("a", "f-13", makeFile(100), { mode: "SECURE" });
    assert.equal(noKey.start.error?.code, "HANDSHAKE_REQUIRED");
  });

  it("SECURE mode returns DECRYPT_FAILED for corrupted chunks and INVALID_PAYLOAD for invalid Base64 or IVs", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");
    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-14", to: "b", fileName: "x.pdf", mimeType: "application/pdf",
      sizeBytes: 100, totalChunks: 1, sha256: "a".repeat(64), mode: "SECURE",
    });
    const ivOk = encodeBase64(new Uint8Array(16));
    const corrupt = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-14", chunkIndex: 0, iv: ivOk, payload: encodeBase64(new Uint8Array(17)),
    });
    assert.equal(corrupt.error?.code, "DECRYPT_FAILED");
    const badB64 = await env.send("a", FILE_ROUTES.chunk, { transferId: "f-14", chunkIndex: 0, iv: ivOk, payload: "###" });
    assert.equal(badB64.error?.code, "INVALID_PAYLOAD");
    const badIv = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-14", chunkIndex: 0, iv: encodeBase64(new Uint8Array(8)), payload: "AAAA",
    });
    assert.equal(badIv.error?.code, "INVALID_PAYLOAD");
  });
});
