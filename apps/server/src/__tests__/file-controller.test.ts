import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import {
  decodeBase64,
  encodeBase64,
  verifyFileAuthorship,
} from "@kripto/crypto";
import {
  buildFileAuthorshipSigningBytes,
  buildFileChunkAad,
  FILE_CHUNK_SIZE_BYTES,
  PROTOCOL_VERSION,
} from "@kripto/protocol";
import type { WebSocket } from "ws";
import { FILE_ROUTES, FileController } from "../controllers/file-controller.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { RoomStore } from "../store/room-store.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";
import {
  createTestCipher,
  createTestDeviceIdentity,
  type TestDeviceIdentity,
} from "./test-helpers.ts";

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

const keyOf = (seed: number) =>
  new Uint8Array(16).map((_, i) => (seed * 29 + i * 5) & 0xff);
const KEYS: Record<string, Uint8Array> = {
  a: keyOf(1),
  b: keyOf(2),
  c: keyOf(3),
};
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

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
  for (let i = 0; i < file.length; i += FILE_CHUNK_SIZE_BYTES) {
    out.push(file.subarray(i, i + FILE_CHUNK_SIZE_BYTES));
  }
  return out;
};

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
});

async function setup(opts: { maxTotalChunks?: number } = {}) {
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
  const cipher = createTestCipher();
  const sockets: Record<string, WebSocket> = {};
  const identities: Record<string, TestDeviceIdentity> = {};
  for (const id of ["a", "b", "c"]) {
    sockets[id] = { readyState: 1 } as unknown as WebSocket;
    const session = sessionStore.upsert(id, `Kisi-${id}`, sockets[id] as WebSocket);
    identities[id] = await createTestDeviceIdentity();
    session.publicKeyBase64 = identities[id].publicKeyBase64;
  }
  const roomStore = new RoomStore();
  const relay = new RelayEngine({
    sessionStore,
    roomStore,
    cipherEngine: cipher,
    sender,
    logger,
  });
  const storage = new FileStorageService(dir);
  const controller = new FileController({
    fileStorage: storage,
    cipherEngine: cipher,
    relayEngine: relay,
    logger,
    maxTotalChunks: opts.maxTotalChunks,
  });
  const router = new MessageRouter(sessionStore, logger);
  controller.register(router);

  let counter = 0;
  const send = async (from: string, type: string, data: unknown) => {
    const raw = Buffer.from(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        kind: "req",
        id: `r${++counter}`,
        type,
        ts: Date.now(),
        data,
      }),
      "utf8",
    );
    await router.dispatch(sockets[from] as WebSocket, from, raw, sender);
    return responses[responses.length - 1] as Res;
  };
  const makeSecure = (id: string) =>
    sessionStore.setSecurityContext(id, "SECURE", "ECDH", KEYS[id] as Uint8Array);
  const pushesTo = (id: string, type?: string) =>
    pushes.filter(
      (p) => p.socket === sockets[id] && (type === undefined || p.type === type),
    );
  const clientSeqs: Record<string, number> = { a: 0, b: 0, c: 0 };

  const upload = async (
    from: string,
    transferId: string,
    file: Uint8Array,
    uploadOpts: {
      to?: string | null;
      mode?: "INSECURE" | "SECURE";
      sha?: string;
      roomId?: string | null;
      tamperSig?: boolean;
      overridePublicKey?: string;
    } = {},
  ) => {
    const mode = uploadOpts.mode ?? "INSECURE";
    const roomId = uploadOpts.roomId ?? null;
    const chunks = splitChunks(file);
    const fileSha = uploadOpts.sha ?? sha256(file);
    const start = await send(from, FILE_ROUTES.start, {
      transferId,
      ...(roomId ? { roomId } : {}),
      to: uploadOpts.to === undefined ? "b" : uploadOpts.to,
      fileName: "rapor.pdf",
      mimeType: "application/pdf",
      sizeBytes: file.length,
      totalChunks: chunks.length,
      sha256: fileSha,
      mode,
    });
    if (!start.ok) {
      return { start, chunkResponses: [] as Res[], end: undefined };
    }
    const chunkResponses: Res[] = [];
    for (const [index, chunk] of chunks.entries()) {
      let nonce: string | null = null;
      let seq: number | null = null;
      let payload = encodeBase64(chunk);
      if (mode === "SECURE") {
        seq = clientSeqs[from] ?? 0;
        clientSeqs[from] = seq + 1;
        const nonceBytes = new Uint8Array(12).fill(index + 1);
        nonce = encodeBase64(nonceBytes);
        const aad = buildFileChunkAad({
          transferId,
          chunkIndex: index,
          roomId,
          seq,
        });
        payload = encodeBase64(
          await cipher.encrypt(chunk, KEYS[from] as Uint8Array, nonceBytes, aad),
        );
      }
      chunkResponses.push(
        await send(from, FILE_ROUTES.chunk, {
          transferId,
          ...(roomId ? { roomId } : {}),
          chunkIndex: index,
          nonce,
          seq,
          payload,
        }),
      );
    }

    const identity = identities[from]!;
    let authorSignatureBase64 = await identity.signFile({
      transferId,
      roomId,
      from,
      fileName: "rapor.pdf",
      mimeType: "application/pdf",
      sizeBytes: file.length,
      totalChunks: chunks.length,
      sha256: fileSha,
    });
    if (uploadOpts.tamperSig) {
      const sigBytes = decodeBase64(authorSignatureBase64)!;
      sigBytes[0] ^= 0xff;
      authorSignatureBase64 = encodeBase64(sigBytes);
    }

    const end = await send(from, FILE_ROUTES.end, {
      transferId,
      ...(roomId ? { roomId } : {}),
      senderPublicKeyBase64:
        uploadOpts.overridePublicKey ?? identity.publicKeyBase64,
      authorSignatureBase64,
    });
    return { start, chunkResponses, end };
  };

  const collectDownload = async (
    id: string,
    transferId: string,
    roomId: string | null = null,
  ) => {
    const key = KEYS[id] as Uint8Array;
    const parts: Uint8Array[] = [];
    const nonces: string[] = [];
    const chunkPushes = pushesTo(id, "file.chunk").filter(
      (p) => p.data.transferId === transferId,
    );
    for (const p of chunkPushes) {
      const body = decodeBase64(p.data.payload) as Uint8Array;
      if (p.data.nonce === null) {
        parts.push(body);
      } else {
        nonces.push(p.data.nonce);
        const aad = buildFileChunkAad({
          transferId,
          chunkIndex: p.data.chunkIndex,
          roomId,
          seq: p.data.seq,
        });
        parts.push(
          await cipher.decrypt(
            body,
            key,
            decodeBase64(p.data.nonce) as Uint8Array,
            aad,
          ),
        );
      }
    }
    return { file: Buffer.concat(parts), nonces, chunkPushes };
  };

  return {
    dir,
    storage,
    controller,
    roomStore,
    pushes,
    responses,
    sockets,
    identities,
    sessionStore,
    logger,
    cipher,
    send,
    makeSecure,
    pushesTo,
    upload,
    collectDownload,
  };
}

async function readStored(
  storage: FileStorageService,
  transferId: string,
): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const chunk of storage.readChunks(transferId)) parts.push(chunk);
  return Buffer.concat(parts);
}

describe("FileController — INSECURE & signed direct transfer", () => {
  it("verifies signature & digest, forwards full authorship metadata in file.available & file.start, and reproduces bytes", async () => {
    const env = await setup();
    const file = makeFile(150_000);
    const { start, chunkResponses, end } = await env.upload("a", "f-1", file);

    assert.deepEqual(start.data, { accepted: true });
    assert.deepEqual(
      chunkResponses.map((r) => r.data),
      [
        { chunkIndex: 0, received: true },
        { chunkIndex: 1, received: true },
        { chunkIndex: 2, received: true },
      ],
    );
    assert.deepEqual(end?.data, { verified: true });
    assert.deepEqual(env.logger.saved, ["f-1"]);

    const available = env.pushesTo("b", "file.available")[0] as Push;
    assert.equal(available.data.from, "a");
    assert.equal(available.data.mimeType, "application/pdf");
    assert.equal(available.data.totalChunks, 3);
    assert.equal(
      available.data.senderPublicKeyBase64,
      env.identities.a!.publicKeyBase64,
    );
    assert.equal(
      await verifyFileAuthorship(
        available.data.senderPublicKeyBase64,
        buildFileAuthorshipSigningBytes({
          transferId: "f-1",
          roomId: null,
          from: "a",
          fileName: "rapor.pdf",
          mimeType: "application/pdf",
          sizeBytes: 150_000,
          totalChunks: 3,
          sha256: sha256(file),
        }),
        available.data.authorSignatureBase64,
      ),
      true,
    );
    assert.equal(env.pushesTo("c", "file.available").length, 0);

    const dl = await env.send("b", FILE_ROUTES.download, { transferId: "f-1" });
    assert.deepEqual(dl.data, { complete: true });
    const startPush = env.pushesTo("b", "file.start")[0] as Push;
    assert.equal(startPush.data.from, "a");
    assert.equal(
      startPush.data.senderPublicKeyBase64,
      env.identities.a!.publicKeyBase64,
    );
    assert.equal(
      startPush.data.authorSignatureBase64,
      available.data.authorSignatureBase64,
    );

    const { file: downloaded } = await env.collectDownload("b", "f-1");
    assert.equal(sha256(downloaded), sha256(file));
  });

  it("broadcasts file announcements to everyone except sender when `to` is empty", async () => {
    const env = await setup();
    const { end } = await env.upload("a", "f-2", makeFile(1000), { to: null });
    assert.equal(end?.ok, true);
    assert.equal(env.pushesTo("b", "file.available").length, 1);
    assert.equal(env.pushesTo("c", "file.available").length, 1);
    assert.equal(
      (await env.send("c", FILE_ROUTES.download, { transferId: "f-2" })).ok,
      true,
    );
  });
});

describe("FileController — SECURE mode (AES-128-GCM + AAD + seq)", () => {
  it("decrypts chunks with sender key + AAD + seq and streams to recipient with fresh 12B nonces and seq", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const file = makeFile(140_000);
    const { end } = await env.upload("a", "f-3", file, { mode: "SECURE" });
    assert.deepEqual(end?.data, { verified: true });
    assert.equal(sha256(await readStored(env.storage, "f-3")), sha256(file));

    const dl = await env.send("b", FILE_ROUTES.download, { transferId: "f-3" });
    assert.deepEqual(dl.data, { complete: true });
    const { file: downloaded, nonces, chunkPushes } = await env.collectDownload(
      "b",
      "f-3",
    );
    assert.equal(sha256(downloaded), sha256(file));
    assert.equal(new Set(nonces).size, 3);
    assert.deepEqual(
      chunkPushes.map((p) => p.data.seq),
      [0, 1, 2],
    );
  });

  it("rejects out-of-order/replayed chunk seq with DECRYPT_FAILED without advancing recvSeq", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const chunk = new Uint8Array(100).fill(9);
    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-seq",
      to: "b",
      fileName: "x.pdf",
      mimeType: "application/pdf",
      sizeBytes: chunk.length,
      totalChunks: 1,
      sha256: sha256(chunk),
      mode: "SECURE",
    });

    const nonce = new Uint8Array(12).fill(1);
    const badAad = buildFileChunkAad({
      transferId: "f-seq",
      chunkIndex: 0,
      roomId: null,
      seq: 5,
    });
    const wrongSeq = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-seq",
      chunkIndex: 0,
      nonce: encodeBase64(nonce),
      seq: 5,
      payload: encodeBase64(
        await env.cipher.encrypt(chunk, KEYS.a!, nonce, badAad),
      ),
    });
    assert.equal(wrongSeq.error?.code, "DECRYPT_FAILED");
    assert.equal(env.sessionStore.get("a")!.recvSeq, 0);
  });

  it("rejects reused AES-GCM nonce across file chunks under the same session key", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const chunk0 = new Uint8Array(65_536).fill(1);
    const chunk1 = new Uint8Array(64).fill(2);
    const full = Buffer.concat([chunk0, chunk1]);

    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-nonce-reuse",
      to: "b",
      fileName: "two-chunks.bin",
      mimeType: "application/octet-stream",
      sizeBytes: full.length,
      totalChunks: 2,
      sha256: sha256(full),
      mode: "SECURE",
    });

    const reusedNonce = new Uint8Array(12).fill(0x99);
    const reusedNonceB64 = encodeBase64(reusedNonce);

    const aad0 = buildFileChunkAad({
      transferId: "f-nonce-reuse",
      chunkIndex: 0,
      roomId: null,
      seq: 0,
    });
    const ok0 = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-nonce-reuse",
      chunkIndex: 0,
      nonce: reusedNonceB64,
      seq: 0,
      payload: encodeBase64(
        await env.cipher.encrypt(chunk0, KEYS.a!, reusedNonce, aad0),
      ),
    });
    assert.equal(ok0.ok, true);
    assert.equal(env.sessionStore.get("a")!.recvSeq, 1);

    const aad1 = buildFileChunkAad({
      transferId: "f-nonce-reuse",
      chunkIndex: 1,
      roomId: null,
      seq: 1,
    });
    const dupNonce = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-nonce-reuse",
      chunkIndex: 1,
      nonce: reusedNonceB64,
      seq: 1,
      payload: encodeBase64(
        await env.cipher.encrypt(chunk1, KEYS.a!, reusedNonce, aad1),
      ),
    });
    assert.equal(dupNonce.error?.code, "DECRYPT_FAILED");
    assert.equal(env.sessionStore.get("a")!.recvSeq, 1);
  });
});

describe("FileController — fail-closed signature & error cases", () => {
  it("aborts and deletes temp file with INVALID_SIGNATURE when author signature is invalid", async () => {
    const env = await setup();
    const { end } = await env.upload("a", "f-bad-sig", makeFile(2000), {
      tamperSig: true,
    });
    assert.equal(end?.error?.code, "INVALID_SIGNATURE");
    assert.equal(env.pushesTo("b", "file.available").length, 0);
    assert.equal(env.storage.getFileRecord("f-bad-sig"), undefined);
    assert.equal((await readdir(env.dir)).length, 0);
  });

  it("aborts and deletes temp file with INVALID_SIGNATURE when senderPublicKey differs from session key", async () => {
    const env = await setup();
    const { end } = await env.upload("a", "f-wrong-key", makeFile(2000), {
      overridePublicKey: env.identities.c!.publicKeyBase64,
    });
    assert.equal(end?.error?.code, "INVALID_SIGNATURE");
    assert.equal(env.storage.getFileRecord("f-wrong-key"), undefined);
    assert.equal((await readdir(env.dir)).length, 0);
  });

  it("aborts and deletes temp file with INVALID_SIGNATURE when session has no registered publicKeyBase64", async () => {
    const env = await setup();
    env.sessionStore.get("a")!.publicKeyBase64 = null;
    const { end } = await env.upload("a", "f-no-key", makeFile(2000));
    assert.equal(end?.error?.code, "INVALID_SIGNATURE");
    assert.equal(env.storage.getFileRecord("f-no-key"), undefined);
    assert.equal((await readdir(env.dir)).length, 0);
  });

  it("wrong SHA-256 returns FILE_HASH_MISMATCH and deletes temp file", async () => {
    const env = await setup();
    const { end } = await env.upload("a", "f-4", makeFile(2000), {
      sha: "0".repeat(64),
    });
    assert.equal(end?.error?.code, "FILE_HASH_MISMATCH");
    assert.equal(env.pushesTo("b", "file.available").length, 0);
    assert.equal(env.storage.getFileRecord("f-4"), undefined);
    assert.equal((await readdir(env.dir)).length, 0);
  });

  it("enforces totalChunks limit from config and rejects mismatched totalChunks", async () => {
    const env = await setup({ maxTotalChunks: 2 });
    const bad = await env.send("a", FILE_ROUTES.start, {
      transferId: "f-5",
      to: "b",
      fileName: "x.pdf",
      mimeType: "application/pdf",
      sizeBytes: 150_000,
      totalChunks: 2,
      sha256: "a".repeat(64),
      mode: "INSECURE",
    });
    assert.equal(bad.error?.code, "INVALID_PAYLOAD");

    const tooManyChunks = await env.send("a", FILE_ROUTES.start, {
      transferId: "f-6",
      to: "b",
      fileName: "x.pdf",
      mimeType: "application/pdf",
      sizeBytes: FILE_CHUNK_SIZE_BYTES * 3,
      totalChunks: 3,
      sha256: "a".repeat(64),
      mode: "INSECURE",
    });
    assert.equal(tooManyChunks.error?.code, "INVALID_PAYLOAD");
  });

  it("returns INVALID_PAYLOAD for out-of-order or incomplete chunks and hijacked transfers", async () => {
    const env = await setup();
    const file = makeFile(150_000);
    const chunks = splitChunks(file);
    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-7",
      to: "b",
      fileName: "x.pdf",
      mimeType: "application/pdf",
      sizeBytes: file.length,
      totalChunks: chunks.length,
      sha256: sha256(file),
      mode: "INSECURE",
    });
    const outOfOrder = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-7",
      chunkIndex: 1,
      nonce: null,
      payload: encodeBase64(chunks[1] as Uint8Array),
    });
    assert.equal(outOfOrder.error?.code, "INVALID_PAYLOAD");

    await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-7",
      chunkIndex: 0,
      nonce: null,
      payload: encodeBase64(chunks[0] as Uint8Array),
    });
    const early = await env.send("a", FILE_ROUTES.end, {
      transferId: "f-7",
      senderPublicKeyBase64: env.identities.a!.publicKeyBase64,
      authorSignatureBase64: encodeBase64(new Uint8Array(64)),
    });
    assert.equal(early.error?.code, "INVALID_PAYLOAD");

    const hijack = await env.send("c", FILE_ROUTES.chunk, {
      transferId: "f-7",
      chunkIndex: 1,
      nonce: null,
      payload: encodeBase64(chunks[1] as Uint8Array),
    });
    assert.equal(hijack.error?.code, "INVALID_PAYLOAD");
  });

  it("download authorization allows only intended recipient", async () => {
    const env = await setup();
    await env.upload("a", "f-10", makeFile(500), { to: "b" });
    assert.equal(
      (await env.send("c", FILE_ROUTES.download, { transferId: "f-10" })).error
        ?.code,
      "TARGET_NOT_FOUND",
    );
    assert.equal(
      (await env.send("a", FILE_ROUTES.download, { transferId: "f-10" })).error
        ?.code,
      "TARGET_NOT_FOUND",
    );
    assert.equal(
      (await env.send("b", FILE_ROUTES.download, { transferId: "f-10" })).ok,
      true,
    );
  });

  it("rejects mode mismatches and SECURE sessions without keys", async () => {
    const env = await setup();
    const wrongMode = await env.upload("a", "f-12", makeFile(100), {
      mode: "SECURE",
    });
    assert.equal(wrongMode.start.error?.code, "MODE_MISMATCH");

    env.sessionStore.setSecurityContext("a", "SECURE", null, null);
    const noKey = await env.upload("a", "f-13", makeFile(100), {
      mode: "SECURE",
    });
    assert.equal(noKey.start.error?.code, "HANDSHAKE_REQUIRED");
  });

  it("SECURE mode returns DECRYPT_FAILED for corrupted tag and INVALID_PAYLOAD for invalid Base64/nonce", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");
    await env.send("a", FILE_ROUTES.start, {
      transferId: "f-14",
      to: "b",
      fileName: "x.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100,
      totalChunks: 1,
      sha256: "a".repeat(64),
      mode: "SECURE",
    });
    const nonceOk = encodeBase64(new Uint8Array(12));
    const corrupt = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-14",
      chunkIndex: 0,
      nonce: nonceOk,
      seq: 0,
      payload: encodeBase64(new Uint8Array(17)),
    });
    assert.equal(corrupt.error?.code, "DECRYPT_FAILED");
    const badB64 = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-14",
      chunkIndex: 0,
      nonce: nonceOk,
      seq: 0,
      payload: "###",
    });
    assert.equal(badB64.error?.code, "INVALID_PAYLOAD");
    const badNonce = await env.send("a", FILE_ROUTES.chunk, {
      transferId: "f-14",
      chunkIndex: 0,
      nonce: encodeBase64(new Uint8Array(8)),
      seq: 0,
      payload: encodeBase64(new Uint8Array(16)),
    });
    assert.equal(badNonce.error?.code, "INVALID_PAYLOAD");
  });

  it("purgeRoomTransfers aborts active uploads and removes completed files only for the target room", async () => {
    const env = await setup();
    const room1 = env.roomStore.createRoom(env.sessionStore.get("a")!, {
      id: "room-purge-1",
      name: "Purge 1",
      visibility: "public",
      mode: "INSECURE",
    });
    const room2 = env.roomStore.createRoom(env.sessionStore.get("b")!, {
      id: "room-purge-2",
      name: "Purge 2",
      visibility: "public",
      mode: "INSECURE",
    });

    // Completed file in room 1
    const r1Done = await env.upload("a", "f-r1-done", makeFile(256), {
      roomId: room1.id,
      to: null,
    });
    assert.equal(r1Done.end?.ok, true);
    // Active unfinished upload in room 1
    const activeBytes = makeFile(128);
    const r1Active = await env.send("a", FILE_ROUTES.start, {
      transferId: "f-r1-active",
      roomId: room1.id,
      to: null,
      fileName: "pending.bin",
      mimeType: "application/octet-stream",
      sizeBytes: activeBytes.byteLength,
      totalChunks: 1,
      sha256: sha256(activeBytes),
      mode: "INSECURE",
    });
    assert.equal(r1Active.ok, true);
    // Completed file in room 2 (must survive purge of room 1)
    const r2Done = await env.upload("b", "f-r2-done", makeFile(256), {
      roomId: room2.id,
      to: null,
    });
    assert.equal(r2Done.end?.ok, true);

    const purged = await env.controller.purgeRoomTransfers(room1.id);
    assert.deepEqual(purged.sort(), ["f-r1-active", "f-r1-done"]);
    assert.equal(env.storage.getFileRecord("f-r1-done"), undefined);
    assert.equal(env.storage.getFileRecord("f-r1-active"), undefined);
    assert.ok(env.storage.getFileRecord("f-r2-done"));
    const remainingFiles = await readdir(env.dir);
    assert.equal(remainingFiles.length, 1);
    assert.match(remainingFiles[0]!, /^f-r2-done_/);
  });
});
