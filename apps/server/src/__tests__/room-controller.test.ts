import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { decodeBase64, encodeBase64 } from "@kripto/crypto";
import {
  buildFileChunkAad,
  buildMessageAad,
  FILE_CHUNK_SIZE_BYTES,
  PROTOCOL_VERSION,
} from "@kripto/protocol";
import type { WebSocket } from "ws";
import { FILE_ROUTES, FileController } from "../controllers/file-controller.ts";
import {
  MESSAGE_ROUTES,
  MessageController,
} from "../controllers/message-controller.ts";
import { ROOM_ROUTES, RoomController } from "../controllers/room-controller.ts";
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
  override logConnection(): void {}
  override logHandshake(): void {}
  override logRelayTraffic(): void {}
  override logFileSaved(): void {}
  override logError(): void {}
}

const keyOf = (seed: number) =>
  new Uint8Array(16).map((_, i) => (seed * 31 + i * 7) & 0xff);
const KEYS: Record<string, Uint8Array> = {
  a: keyOf(1),
  b: keyOf(2),
  c: keyOf(3),
};
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) {
    await rm(dir, { recursive: true, force: true });
  }
});

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), "kripto-room-test-"));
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
  const roomStore = new RoomStore();
  const logger = new QuietLogger();
  const cipher = createTestCipher();
  const fileStorage = new FileStorageService(dir);

  const sockets: Record<string, WebSocket> = {};
  const identities: Record<string, TestDeviceIdentity> = {};
  for (const id of ["a", "b", "c"]) {
    sockets[id] = { readyState: 1 } as unknown as WebSocket;
    sessionStore.upsert(id, `User-${id}`, sockets[id] as WebSocket);
    identities[id] = await createTestDeviceIdentity();
  }

  const relayEngine = new RelayEngine({
    sessionStore,
    roomStore,
    cipherEngine: cipher,
    sender,
    logger,
  });
  const roomController = new RoomController({
    roomStore,
    sessionStore,
    sender,
    cipherEngine: cipher,
  });
  const messageController = new MessageController({ relayEngine });
  const fileController = new FileController({
    fileStorage,
    cipherEngine: cipher,
    relayEngine,
    logger,
  });

  const router = new MessageRouter(sessionStore, logger);
  roomController.register(router);
  messageController.register(router);
  fileController.register(router);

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

  return {
    pushes,
    responses,
    sockets,
    identities,
    sessionStore,
    roomStore,
    fileStorage,
    cipher,
    roomController,
    send,
    makeSecure,
    pushesTo,
  };
}

describe("RoomStore & RoomController", () => {
  it("creates/lists rooms, validates P-256 publicKeyBase64 on session.profile, and enforces FORBIDDEN immutability", async () => {
    const env = await setup();

    const pubRes = await env.send("a", ROOM_ROUTES.create, {
      id: "genel-oda",
      name: "Genel Oda",
      visibility: "public",
      mode: "SECURE",
    });
    assert.equal(pubRes.ok, true);
    assert.equal(pubRes.data.room.id, "genel-oda");

    const privRes = await env.send("a", ROOM_ROUTES.create, {
      name: "Gizli Proje",
      visibility: "private",
      mode: "SECURE",
    });
    assert.equal(privRes.ok, true);
    const privRoom = privRes.data.room;
    assert.match(privRoom.joinCode, /^\d{6}$/);

    const listB = await env.send("b", ROOM_ROUTES.list, {});
    assert.deepEqual(
      listB.data.rooms.map((r: { id: string }) => r.id),
      ["genel-oda"],
    );

    const badJoin = await env.send("b", ROOM_ROUTES.join, {
      joinCode: "000000",
    });
    assert.equal(badJoin.error?.code, "INVALID_JOIN_CODE");

    const okJoin = await env.send("b", ROOM_ROUTES.join, {
      joinCode: privRoom.joinCode,
    });
    assert.equal(okJoin.ok, true);
    assert.equal(okJoin.data.roomId, privRoom.id);
    assert.equal(okJoin.data.members.length, 2);

    // Invalid P-256 public key rejected with INVALID_PAYLOAD
    const offCurve = new Uint8Array(65);
    offCurve[0] = 0x04;
    offCurve[64] = 1;
    const badKeyProf = await env.send("b", ROOM_ROUTES.profile, {
      publicKeyBase64: encodeBase64(offCurve),
    });
    assert.equal(badKeyProf.error?.code, "INVALID_PAYLOAD");

    // Register valid P-256 public key on profile and propagate to room.members & clients.list
    const bPubKey = env.identities.b!.publicKeyBase64;
    const tinyPngDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const prof = await env.send("b", ROOM_ROUTES.profile, {
      displayName: "Betül",
      avatarUrl: tinyPngDataUrl,
      publicKeyBase64: bPubKey,
    });
    assert.equal(prof.ok, true);
    assert.equal(prof.data.displayName, "Betül");
    assert.equal(prof.data.publicKeyBase64, bPubKey);
    assert.match(prof.data.avatarUrl, /^\/avatars\/[0-9a-f]{32}\.png$/);

    const lastMembersPush = env.pushesTo("a", "room.members").at(-1);
    const bMember = lastMembersPush?.data.members.find(
      (m: { clientId: string }) => m.clientId === "b",
    );
    assert.equal(bMember?.name, "Betül");
    assert.equal(bMember?.avatarUrl, prof.data.avatarUrl);
    assert.equal(bMember?.publicKeyBase64, bPubKey);
    assert.equal(
      env.sessionStore
        .getClientSummaries()
        .find((c) => c.clientId === "b")?.publicKeyBase64,
      bPubKey,
    );

    // Changing to a different public key in the same session must return FORBIDDEN
    const replaceKey = await env.send("b", ROOM_ROUTES.profile, {
      publicKeyBase64: env.identities.c!.publicKeyBase64,
    });
    assert.equal(replaceKey.error?.code, "FORBIDDEN");

    // Re-sending the exact same key is idempotent
    const sameKey = await env.send("b", ROOM_ROUTES.profile, {
      publicKeyBase64: bPubKey,
    });
    assert.equal(sameKey.ok, true);
  });

  it("creates and revokes room codes and enforces kick, ban, and permission checks", async () => {
    const env = await setup();

    const privRes = await env.send("a", ROOM_ROUTES.create, {
      name: "Özel",
      visibility: "private",
      mode: "SECURE",
    });
    const roomId = privRes.data.room.id;

    const forbid = await env.send("b", ROOM_ROUTES.codeCreate, {
      roomId,
      ttlMs: 60_000,
    });
    assert.equal(forbid.error?.code, "FORBIDDEN");

    const codeRes = await env.send("a", ROOM_ROUTES.codeCreate, {
      roomId,
      ttlMs: 60_000,
    });
    assert.equal(codeRes.ok, true);
    const createdCode = codeRes.data.joinCode;
    assert.match(createdCode.code, /^\d{6}$/);

    await env.send("a", ROOM_ROUTES.codeRevoke, {
      roomId,
      codeId: createdCode.id,
    });
    const afterRevoke = await env.send("b", ROOM_ROUTES.join, {
      roomId,
      joinCode: createdCode.code,
    });
    assert.equal(afterRevoke.error?.code, "INVALID_JOIN_CODE");

    await env.send("b", ROOM_ROUTES.join, {
      roomId,
      joinCode: privRes.data.room.joinCode,
    });
    await env.send("a", ROOM_ROUTES.kick, { roomId, clientId: "b" });
    assert.equal(env.roomStore.isMember(roomId, "b"), false);

    await env.send("b", ROOM_ROUTES.join, {
      roomId,
      joinCode: privRes.data.room.joinCode,
    });
    await env.send("a", ROOM_ROUTES.ban, { roomId, clientId: "b" });
    assert.equal(env.roomStore.isBanned(roomId, "b"), true);

    const bannedJoin = await env.send("b", ROOM_ROUTES.join, {
      roomId,
      joinCode: privRes.data.room.joinCode,
    });
    assert.equal(bannedJoin.error?.code, "BANNED");
  });

  it("room mode policy encrypts live messages and chat.history with AES-128-GCM + AAD + sequential sendSeq", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");

    await env.send("a", ROOM_ROUTES.create, {
      id: "secure-room",
      name: "Güvenli",
      visibility: "public",
      mode: "SECURE",
    });

    const nonce0 = new Uint8Array(12).fill(1);
    const aad0 = buildMessageAad({
      messageId: "m-solo",
      roomId: "secure-room",
      from: "a",
      mode: "SECURE",
      seq: 0,
    });
    const solo = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-solo",
      roomId: "secure-room",
      mode: "SECURE",
      aesEngine: "MANUAL",
      nonce: encodeBase64(nonce0),
      seq: 0,
      payload: encodeBase64(
        await env.cipher.encrypt(
          new TextEncoder().encode("İlk mesaj"),
          KEYS.a!,
          nonce0,
          aad0,
        ),
      ),
    });
    assert.equal(solo.ok, true);
    assert.deepEqual(solo.data.deliveredTo, []);

    await env.send("b", ROOM_ROUTES.join, { roomId: "secure-room" });

    const policyErr = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-plain",
      roomId: "secure-room",
      mode: "INSECURE",
      nonce: null,
      payload: "yasak",
    });
    assert.equal(policyErr.error?.code, "MODE_MISMATCH");

    const nonce1 = new Uint8Array(12).fill(2);
    const aad1 = buildMessageAad({
      messageId: "m-sec",
      roomId: "secure-room",
      from: "a",
      mode: "SECURE",
      seq: 1,
    });
    const secMsg = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-sec",
      roomId: "secure-room",
      mode: "SECURE",
      aesEngine: "LIBRARY",
      nonce: encodeBase64(nonce1),
      seq: 1,
      payload: encodeBase64(
        await env.cipher.encrypt(
          new TextEncoder().encode("Oda sırrı"),
          KEYS.a!,
          nonce1,
          aad1,
        ),
      ),
    });
    assert.equal(secMsg.ok, true);
    assert.deepEqual(secMsg.data.deliveredTo, ["b"]);
    assert.equal(env.pushesTo("c", "chat.message").length, 0);

    const pushB = env
      .pushesTo("b", "chat.message")
      .find((p) => p.data.messageId === "m-sec");
    assert.ok(pushB);
    assert.equal(pushB.data.roomId, "secure-room");
    assert.equal(pushB.data.seq, 0);
    const decrypted = new TextDecoder().decode(
      await env.cipher.decrypt(
        decodeBase64(pushB.data.payload)!,
        KEYS.b!,
        decodeBase64(pushB.data.nonce)!,
        buildMessageAad({
          messageId: "m-sec",
          roomId: "secure-room",
          from: "a",
          mode: "SECURE",
          seq: 0,
        }),
      ),
    );
    assert.equal(decrypted, "Oda sırrı");

    // History returns both messages in array order with consecutive sendSeq (1, 2) preserving original `from: "a"`
    const histAll = await env.send("b", ROOM_ROUTES.history, {
      roomId: "secure-room",
      limit: 10,
    });
    assert.equal(histAll.ok, true);
    assert.equal(histAll.data.messages.length, 2);
    assert.deepEqual(
      histAll.data.messages.map((m: { seq: number }) => m.seq),
      [1, 2],
    );
    assert.equal(histAll.data.messages[0].text, undefined);
    const histTexts = await Promise.all(
      histAll.data.messages.map(async (m: any) =>
        new TextDecoder().decode(
          await env.cipher.decrypt(
            decodeBase64(m.payload)!,
            KEYS.b!,
            decodeBase64(m.nonce)!,
            buildMessageAad({
              messageId: m.id,
              roomId: m.roomId,
              from: m.from,
              mode: "SECURE",
              seq: m.seq,
            }),
          ),
        ),
      ),
    );
    assert.deepEqual(histTexts, ["İlk mesaj", "Oda sırrı"]);

    // INSECURE room allows SECURE session to send plaintext
    await env.send("a", ROOM_ROUTES.create, {
      id: "insecure-room",
      name: "Açık",
      visibility: "public",
      mode: "INSECURE",
    });
    await env.send("b", ROOM_ROUTES.join, { roomId: "insecure-room" });

    const openMsg = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-open",
      roomId: "insecure-room",
      mode: "INSECURE",
      nonce: null,
      payload: "Herkese selam",
    });
    assert.equal(openMsg.ok, true);
    assert.deepEqual(openMsg.data.deliveredTo, ["b"]);
    assert.equal(env.pushesTo("c", "chat.message").length, 0);
  });

  it("uploads signed encrypted files in a room, preserves authorship fields in history, and allows members to download", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");
    await env.send("a", ROOM_ROUTES.profile, {
      publicKeyBase64: env.identities.a!.publicKeyBase64,
    });

    await env.send("a", ROOM_ROUTES.create, {
      id: "dosya-odasi",
      name: "Dosya Odası",
      visibility: "public",
      mode: "SECURE",
    });
    await env.send("b", ROOM_ROUTES.join, { roomId: "dosya-odasi" });

    // Cancel active upload
    const cancelledFile = new Uint8Array(100).fill(5);
    await env.send("a", FILE_ROUTES.start, {
      transferId: "t-cancel",
      roomId: "dosya-odasi",
      fileName: "iptal.bin",
      mimeType: "application/octet-stream",
      sizeBytes: cancelledFile.length,
      totalChunks: 1,
      sha256: sha256(cancelledFile),
      mode: "SECURE",
    });
    const cancelRes = await env.send("a", FILE_ROUTES.cancel, {
      transferId: "t-cancel",
      roomId: "dosya-odasi",
    });
    assert.deepEqual(cancelRes.data, { cancelled: true });

    // Signed 2-chunk upload
    const file = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 500).map(
      (_, i) => (i * 19 + 1) & 0xff,
    );
    const totalChunks = 2;
    const fileSha = sha256(file);
    const startRes = await env.send("a", FILE_ROUTES.start, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
      fileName: "sunum.pdf",
      mimeType: "application/pdf",
      description: "Kripto sunumu",
      sizeBytes: file.length,
      totalChunks,
      sha256: fileSha,
      mode: "SECURE",
      aesEngine: "MANUAL",
    });
    assert.equal(startRes.ok, true);

    for (let idx = 0; idx < totalChunks; idx += 1) {
      const slice = file.subarray(
        idx * FILE_CHUNK_SIZE_BYTES,
        (idx + 1) * FILE_CHUNK_SIZE_BYTES,
      );
      const nonce = new Uint8Array(12).fill(idx + 10);
      const aad = buildFileChunkAad({
        transferId: "t-room-1",
        chunkIndex: idx,
        roomId: "dosya-odasi",
        seq: idx,
      });
      const chunkRes = await env.send("a", FILE_ROUTES.chunk, {
        transferId: "t-room-1",
        roomId: "dosya-odasi",
        chunkIndex: idx,
        nonce: encodeBase64(nonce),
        seq: idx,
        payload: encodeBase64(await env.cipher.encrypt(slice, KEYS.a!, nonce, aad)),
      });
      assert.equal(chunkRes.ok, true);
    }

    const authorSig = await env.identities.a!.signFile({
      transferId: "t-room-1",
      roomId: "dosya-odasi",
      from: "a",
      fileName: "sunum.pdf",
      mimeType: "application/pdf",
      sizeBytes: file.length,
      totalChunks,
      sha256: fileSha,
    });
    const endRes = await env.send("a", FILE_ROUTES.end, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
      senderPublicKeyBase64: env.identities.a!.publicKeyBase64,
      authorSignatureBase64: authorSig,
    });
    assert.deepEqual(endRes.data, { verified: true });
    assert.equal(env.pushesTo("c", "file.available").length, 0);
    const availB = env.pushesTo("b", "file.available")[0]!.data;
    assert.equal(availB.roomId, "dosya-odasi");
    assert.equal(availB.from, "a");
    assert.equal(availB.mimeType, "application/pdf");
    assert.equal(availB.totalChunks, 2);
    assert.equal(availB.senderPublicKeyBase64, env.identities.a!.publicKeyBase64);
    assert.equal(availB.authorSignatureBase64, authorSig);

    // Non-member C cannot download
    const cDownload = await env.send("c", FILE_ROUTES.download, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
    });
    assert.equal(cDownload.error?.code, "TARGET_NOT_FOUND");

    // Member B downloads and verifies GCM AAD + seq + SHA-256
    const bDownload = await env.send("b", FILE_ROUTES.download, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
    });
    assert.deepEqual(bDownload.data, { complete: true });

    const bChunks = await Promise.all(
      env.pushesTo("b", "file.chunk").map((p) =>
        env.cipher.decrypt(
          decodeBase64(p.data.payload)!,
          KEYS.b!,
          decodeBase64(p.data.nonce)!,
          buildFileChunkAad({
            transferId: p.data.transferId,
            chunkIndex: p.data.chunkIndex,
            roomId: p.data.roomId,
            seq: p.data.seq,
          }),
        ),
      ),
    );
    assert.equal(sha256(Buffer.concat(bChunks)), fileSha);

    // Late joiner C sees full signature metadata in chat.history
    await env.send("c", ROOM_ROUTES.join, { roomId: "dosya-odasi" });
    const histC = await env.send("c", ROOM_ROUTES.history, {
      roomId: "dosya-odasi",
    });
    assert.equal(histC.ok, true);
    assert.equal(histC.data.transfers.length, 1);
    const histTransfer = histC.data.transfers[0];
    assert.equal(histTransfer.transferId, "t-room-1");
    assert.equal(histTransfer.from, "a");
    assert.equal(histTransfer.mimeType, "application/pdf");
    assert.equal(histTransfer.totalChunks, 2);
    assert.equal(
      histTransfer.senderPublicKeyBase64,
      env.identities.a!.publicKeyBase64,
    );
    assert.equal(histTransfer.authorSignatureBase64, authorSig);
  });

  it("enforces single-room rule, owner rejoin without code, and room.preview privacy", async () => {
    const env = await setup();

    await env.send("a", ROOM_ROUTES.create, {
      id: "oda-1",
      name: "Birinci Oda",
      visibility: "public",
      mode: "INSECURE",
    });
    await env.send("b", ROOM_ROUTES.join, { roomId: "oda-1" });
    await env.send("c", ROOM_ROUTES.create, {
      id: "oda-2",
      name: "İkinci Oda",
      visibility: "public",
      mode: "INSECURE",
    });

    await env.send("a", ROOM_ROUTES.join, { roomId: "oda-2" });
    assert.equal(env.roomStore.isMember("oda-1", "a"), false);
    assert.equal(env.roomStore.isMember("oda-2", "a"), true);

    const privCreate = await env.send("a", ROOM_ROUTES.create, {
      id: "gizli-oda",
      name: "Gizli Lab",
      visibility: "private",
      mode: "SECURE",
    });
    const privCode = privCreate.data.room.joinCode as string;
    await env.send("a", ROOM_ROUTES.leave, { roomId: "gizli-oda" });
    assert.equal(
      (await env.send("a", ROOM_ROUTES.join, { roomId: "gizli-oda" })).ok,
      true,
    );

    const privateLocked = await env.send("b", ROOM_ROUTES.preview, {
      roomId: "gizli-oda",
    });
    assert.equal(privateLocked.data.requiresCode, true);
    assert.equal(privateLocked.data.room, undefined);

    const privateUnlocked = await env.send("b", ROOM_ROUTES.preview, {
      roomId: "gizli-oda",
      joinCode: privCode,
    });
    assert.equal(privateUnlocked.data.codeValid, true);
    assert.equal(privateUnlocked.data.room.name, "Gizli Lab");
  });

  it("windows chat.history transfers by page and falls back to beforeTimestamp", async () => {
    const env = await setup();

    await env.send("a", ROOM_ROUTES.create, {
      id: "hist-window",
      name: "Tarihçe Penceresi",
      visibility: "public",
      mode: "INSECURE",
    });

    env.roomStore.appendMessage("hist-window", {
      id: "msg-1",
      roomId: "hist-window",
      from: "a",
      fromName: "User-a",
      mode: "INSECURE",
      text: "ilk mesaj",
      timestamp: 1000,
      status: "sent",
    });
    env.roomStore.appendTransfer("hist-window", {
      transferId: "t-hist-1",
      roomId: "hist-window",
      from: "a",
      fromName: "User-a",
      fileName: "owl.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
      totalChunks: 1,
      sha256: "a".repeat(64),
      mode: "INSECURE",
      timestamp: 1005,
    });
    for (let i = 2; i <= 6; i += 1) {
      env.roomStore.appendMessage("hist-window", {
        id: `msg-${i}`,
        roomId: "hist-window",
        from: "a",
        fromName: "User-a",
        mode: "INSECURE",
        text: `mesaj-${i}`,
        timestamp: 1000 + i * 5,
        status: "sent",
      });
    }

    const page1 = await env.send("a", ROOM_ROUTES.history, {
      roomId: "hist-window",
      limit: 3,
    });
    assert.equal(page1.data.hasMore, true);
    assert.equal(page1.data.transfers.length, 0);

    const page1Msg4Ts = page1.data.messages[0].timestamp as number;
    const page2 = await env.send("a", ROOM_ROUTES.history, {
      roomId: "hist-window",
      limit: 10,
      beforeId: "msg-4",
      beforeTimestamp: page1Msg4Ts,
    });
    assert.equal(page2.data.hasMore, false);
    assert.deepEqual(
      page2.data.transfers.map((t: { transferId: string }) => t.transferId),
      ["t-hist-1"],
    );

    const fallbackPage = await env.send("a", ROOM_ROUTES.history, {
      roomId: "hist-window",
      limit: 10,
      beforeId: "file-not-a-message",
      beforeTimestamp: page1Msg4Ts,
    });
    assert.deepEqual(
      fallbackPage.data.transfers.map(
        (t: { transferId: string }) => t.transferId,
      ),
      ["t-hist-1"],
    );
  });

  it("kick pushes room.members without kicked user and ban delivers room.updated before room.members", async () => {
    const env = await setup();

    await env.send("a", ROOM_ROUTES.create, {
      id: "mod-oda",
      name: "Moderasyon Odası",
      visibility: "public",
      mode: "SECURE",
    });
    await env.send("b", ROOM_ROUTES.join, { roomId: "mod-oda" });
    await env.send("c", ROOM_ROUTES.join, { roomId: "mod-oda" });

    const beforeKickCountB = env.pushesTo("b").length;
    await env.send("a", ROOM_ROUTES.kick, { roomId: "mod-oda", clientId: "b" });
    const kickMembersPush = env
      .pushesTo("b")
      .slice(beforeKickCountB)
      .find((p) => p.type === "room.members");
    assert.ok(kickMembersPush);
    assert.equal(
      kickMembersPush.data.members.some(
        (m: { clientId: string }) => m.clientId === "b",
      ),
      false,
    );

    const beforeBanCountC = env.pushesTo("c").length;
    await env.send("a", ROOM_ROUTES.ban, { roomId: "mod-oda", clientId: "c" });
    const banPushesC = env.pushesTo("c").slice(beforeBanCountC);
    const updatedIdx = banPushesC.findIndex((p) => p.type === "room.updated");
    const membersIdx = banPushesC.findIndex((p) => p.type === "room.members");
    assert.ok(updatedIdx !== -1 && membersIdx !== -1 && updatedIdx < membersIdx);
  });
});
