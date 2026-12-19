import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { WebSocket } from "ws";
import { CipherEngine } from "@kripto/crypto";
import { FILE_CHUNK_SIZE_BYTES, PROTOCOL_VERSION } from "@kripto/protocol";
import { FILE_ROUTES, FileController } from "../controllers/file-controller.ts";
import { MESSAGE_ROUTES, MessageController } from "../controllers/message-controller.ts";
import { ROOM_ROUTES, RoomController } from "../controllers/room-controller.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { RoomStore } from "../store/room-store.ts";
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
  override logConnection(): void {}
  override logHandshake(): void {}
  override logRelayTraffic(): void {}
  override logFileSaved(): void {}
  override logError(): void {}
}

const keyOf = (seed: number) => new Uint8Array(16).map((_, i) => (seed * 31 + i * 7) & 0xff);
const KEYS: Record<string, Uint8Array> = { a: keyOf(1), b: keyOf(2), c: keyOf(3) };
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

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
  const cipher = new CipherEngine("MANUAL");
  const fileStorage = new FileStorageService(dir);

  const sockets: Record<string, WebSocket> = {};
  for (const id of ["a", "b", "c"]) {
    sockets[id] = { readyState: 1 } as unknown as WebSocket;
    sessionStore.upsert(id, `User-${id}`, sockets[id] as WebSocket);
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
      JSON.stringify({ v: PROTOCOL_VERSION, kind: "req", id: `r${++counter}`, type, ts: Date.now(), data }),
      "utf8",
    );
    await router.dispatch(sockets[from] as WebSocket, from, raw, sender);
    return responses[responses.length - 1] as Res;
  };
  const makeSecure = (id: string) =>
    sessionStore.setSecurityContext(id, "SECURE", "ECDH", KEYS[id] as Uint8Array);
  const pushesTo = (id: string, type?: string) =>
    pushes.filter((p) => p.socket === sockets[id] && (type === undefined || p.type === type));

  return {
    pushes,
    responses,
    sockets,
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
  it("creates and lists public and private rooms, joins by code, and updates profiles", async () => {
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

    // B yalnızca herkese açık odayı görür, özel odayı göremez
    const listB = await env.send("b", ROOM_ROUTES.list, {});
    assert.deepEqual(
      listB.data.rooms.map((r: { id: string }) => r.id),
      ["genel-oda"],
    );

    // Yanlış kodla giriş INVALID_JOIN_CODE döner
    const badJoin = await env.send("b", ROOM_ROUTES.join, { joinCode: "000000" });
    assert.equal(badJoin.error?.code, "INVALID_JOIN_CODE");

    // Doğru 6 haneli kodla giriş odayı ve üyeleri döner
    const okJoin = await env.send("b", ROOM_ROUTES.join, { joinCode: privRoom.joinCode });
    assert.equal(okJoin.ok, true);
    assert.equal(okJoin.data.roomId, privRoom.id);
    assert.equal(okJoin.data.members.length, 2);

    // Profil güncellemesi odadaki üyelere yansır
    const prof = await env.send("b", ROOM_ROUTES.profile, {
      displayName: "Betül",
      avatarUrl: "data:image/png;base64,AAAA",
    });
    assert.equal(prof.ok, true);
    assert.equal(prof.data.displayName, "Betül");
    const lastMembersPush = env.pushesTo("a", "room.members").at(-1);
    assert.equal(
      lastMembersPush?.data.members.find((m: { clientId: string }) => m.clientId === "b")?.name,
      "Betül",
    );
  });

  it("creates and revokes room codes and enforces kick, ban, and permission checks", async () => {
    const env = await setup();

    const privRes = await env.send("a", ROOM_ROUTES.create, {
      name: "Özel",
      visibility: "private",
      mode: "SECURE",
    });
    const roomId = privRes.data.room.id;

    // Kurucu olmayan kullanıcı kod üretemez
    const forbid = await env.send("b", ROOM_ROUTES.codeCreate, { roomId, ttlMs: 60_000 });
    assert.equal(forbid.error?.code, "FORBIDDEN");

    const codeRes = await env.send("a", ROOM_ROUTES.codeCreate, { roomId, ttlMs: 60_000 });
    assert.equal(codeRes.ok, true);
    const createdCode = codeRes.data.joinCode;
    assert.match(createdCode.code, /^\d{6}$/);

    // İptal edildikten sonra kod geçersiz olur
    await env.send("a", ROOM_ROUTES.codeRevoke, { roomId, codeId: createdCode.id });
    const afterRevoke = await env.send("b", ROOM_ROUTES.join, {
      roomId,
      joinCode: createdCode.code,
    });
    assert.equal(afterRevoke.error?.code, "INVALID_JOIN_CODE");

    // İlk kod ile katılır, sonra atılır (tekrar katılabilir), yasaklanınca katılamaz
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

  it("room mode policy rejects plaintext in SECURE rooms and allows it in INSECURE rooms for SECURE sessions", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");

    await env.send("a", ROOM_ROUTES.create, {
      id: "secure-room",
      name: "Güvenli",
      visibility: "public",
      mode: "SECURE",
    });

    // Tek başına odada mesaj göndermek TARGET_NOT_FOUND fırlatmaz
    const iv0 = new Uint8Array(16).fill(1);
    const solo = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-solo",
      roomId: "secure-room",
      mode: "SECURE",
      aesEngine: "MANUAL",
      iv: encodeBase64(iv0),
      payload: encodeBase64(await env.cipher.encrypt(new TextEncoder().encode("İlk mesaj"), KEYS.a!, iv0)),
    });
    assert.equal(solo.ok, true);
    assert.deepEqual(solo.data.deliveredTo, []);

    // B güvenli odaya katılır, C katılmaz (izolasyon kontrolü)
    await env.send("b", ROOM_ROUTES.join, { roomId: "secure-room" });

    // SECURE odada INSECURE mesaj reddedilir
    const policyErr = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-plain",
      roomId: "secure-room",
      mode: "INSECURE",
      iv: null,
      payload: "yasak",
    });
    assert.equal(policyErr.error?.code, "MODE_MISMATCH");

    // SECURE odada şifreli mesaj yalnızca oda üyesi B'ye gider, geçmişte tutulur
    const iv1 = new Uint8Array(16).fill(2);
    const secMsg = await env.send("a", MESSAGE_ROUTES.send, {
      messageId: "m-sec",
      roomId: "secure-room",
      mode: "SECURE",
      aesEngine: "LIBRARY",
      iv: encodeBase64(iv1),
      payload: encodeBase64(await env.cipher.encrypt(new TextEncoder().encode("Oda sırrı"), KEYS.a!, iv1)),
    });
    assert.equal(secMsg.ok, true);
    assert.deepEqual(secMsg.data.deliveredTo, ["b"]);
    assert.equal(env.pushesTo("c", "chat.message").length, 0);

    const pushB = env.pushesTo("b", "chat.message").find((p) => p.data.messageId === "m-sec");
    assert.ok(pushB);
    assert.equal(pushB.data.roomId, "secure-room");
    const decrypted = new TextDecoder().decode(
      await env.cipher.decrypt(decodeBase64(pushB.data.payload)!, KEYS.b!, decodeBase64(pushB.data.iv)!),
    );
    assert.equal(decrypted, "Oda sırrı");

    // Geçmiş sorgusu sayfalaması: SECURE geçmiş B'nin anahtarıyla şifreli döner (düz text sızmaz)
    const hist1 = await env.send("b", ROOM_ROUTES.history, {
      roomId: "secure-room",
      limit: 1,
    });
    assert.equal(hist1.ok, true);
    assert.equal(hist1.data.hasMore, true);
    assert.equal(hist1.data.messages.length, 1);
    assert.equal(hist1.data.messages[0].id, "m-sec");
    assert.equal(hist1.data.messages[0].text, undefined);
    const hist1Text = new TextDecoder().decode(
      await env.cipher.decrypt(
        decodeBase64(hist1.data.messages[0].payload)!,
        KEYS.b!,
        decodeBase64(hist1.data.messages[0].iv)!,
      ),
    );
    assert.equal(hist1Text, "Oda sırrı");

    const hist2 = await env.send("b", ROOM_ROUTES.history, {
      roomId: "secure-room",
      limit: 1,
      beforeId: "m-sec",
    });
    assert.equal(hist2.ok, true);
    assert.equal(hist2.data.hasMore, false);
    assert.equal(hist2.data.messages[0].id, "m-solo");
    const hist2Text = new TextDecoder().decode(
      await env.cipher.decrypt(
        decodeBase64(hist2.data.messages[0].payload)!,
        KEYS.b!,
        decodeBase64(hist2.data.messages[0].iv)!,
      ),
    );
    assert.equal(hist2Text, "İlk mesaj");

    // INSECURE odada SECURE oturuma sahip A düz metin mesaj gönderebilir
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
      iv: null,
      payload: "Herkese selam",
    });
    assert.equal(openMsg.ok, true);
    assert.deepEqual(openMsg.data.deliveredTo, ["b"]);
    assert.equal(env.pushesTo("c", "chat.message").length, 0);
  });

  it("uploads encrypted files in a room, handles file.cancel, and allows room members to download", async () => {
    const env = await setup();
    env.makeSecure("a");
    env.makeSecure("b");

    await env.send("a", ROOM_ROUTES.create, {
      id: "dosya-odasi",
      name: "Dosya Odası",
      visibility: "public",
      mode: "SECURE",
    });
    await env.send("b", ROOM_ROUTES.join, { roomId: "dosya-odasi" });

    // Aktif yükleme iptal edilebilir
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

    // 2 parçalı gerçek yükleme ve indirme (üye olmayan C alamaz)
    const file = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 500).map((_, i) => (i * 19 + 1) & 0xff);
    const totalChunks = 2;
    const startRes = await env.send("a", FILE_ROUTES.start, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
      fileName: "sunum.pdf",
      mimeType: "application/pdf",
      description: "Kripto sunumu",
      sizeBytes: file.length,
      totalChunks,
      sha256: sha256(file),
      mode: "SECURE",
      aesEngine: "MANUAL",
    });
    assert.equal(startRes.ok, true);

    for (let idx = 0; idx < totalChunks; idx += 1) {
      const slice = file.subarray(idx * FILE_CHUNK_SIZE_BYTES, (idx + 1) * FILE_CHUNK_SIZE_BYTES);
      const iv = new Uint8Array(16).fill(idx + 10);
      const chunkRes = await env.send("a", FILE_ROUTES.chunk, {
        transferId: "t-room-1",
        roomId: "dosya-odasi",
        chunkIndex: idx,
        iv: encodeBase64(iv),
        payload: encodeBase64(await env.cipher.encrypt(slice, KEYS.a!, iv)),
      });
      assert.equal(chunkRes.ok, true);
    }

    const endRes = await env.send("a", FILE_ROUTES.end, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
    });
    assert.deepEqual(endRes.data, { verified: true });
    assert.equal(env.pushesTo("c", "file.available").length, 0);
    assert.equal(env.pushesTo("b", "file.available")[0]?.data.roomId, "dosya-odasi");

    // Üye olmayan C indiremez
    const cDownload = await env.send("c", FILE_ROUTES.download, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
    });
    assert.equal(cDownload.error?.code, "TARGET_NOT_FOUND");

    // Üye B indirir ve SHA-256 eşleşir
    const bDownload = await env.send("b", FILE_ROUTES.download, {
      transferId: "t-room-1",
      roomId: "dosya-odasi",
    });
    assert.deepEqual(bDownload.data, { complete: true });

    const bChunks = await Promise.all(
      env
        .pushesTo("b", "file.chunk")
        .map((p) =>
          env.cipher.decrypt(decodeBase64(p.data.payload)!, KEYS.b!, decodeBase64(p.data.iv)!),
        ),
    );
    assert.equal(sha256(Buffer.concat(bChunks)), sha256(file));

    // Sonradan odaya katılan C ilk geçmiş sorgusunda önceki dosya aktarımını görür ve indirebilir
    await env.send("c", ROOM_ROUTES.join, { roomId: "dosya-odasi" });
    const histC = await env.send("c", ROOM_ROUTES.history, { roomId: "dosya-odasi" });
    assert.equal(histC.ok, true);
    assert.equal(histC.data.transfers.length, 1);
    assert.equal(histC.data.transfers[0].transferId, "t-room-1");
    assert.equal(histC.data.transfers[0].fileName, "sunum.pdf");
  });

  it("enforces the single-room rule, allows the owner to rejoin a private room without a code, and protects room.preview privacy", async () => {
    const env = await setup();

    // A oda 1'i oluşturur, sonra oda 2'ye katılır -> oda 1'den otomatik çıkarılır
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
    const lastOda1Members = env
      .pushesTo("b", "room.members")
      .filter((p) => p.data.roomId === "oda-1")
      .at(-1);
    assert.deepEqual(
      lastOda1Members?.data.members.map((m: { clientId: string }) => m.clientId),
      ["b"],
    );

    // Özel oda: kurucu A ayrılıp tekrar kodsuz katılabilir ve listede görmeye devam eder
    const privCreate = await env.send("a", ROOM_ROUTES.create, {
      id: "gizli-oda",
      name: "Gizli Lab",
      description: "Davetliler için",
      visibility: "private",
      mode: "SECURE",
    });
    const privCode = privCreate.data.room.joinCode as string;
    await env.send("a", ROOM_ROUTES.leave, { roomId: "gizli-oda" });
    const listA = await env.send("a", ROOM_ROUTES.list, {});
    assert.ok(listA.data.rooms.some((r: { id: string }) => r.id === "gizli-oda"));
    const rejoinOwner = await env.send("a", ROOM_ROUTES.join, { roomId: "gizli-oda" });
    assert.equal(rejoinOwner.ok, true);

    // room.preview kontrolleri
    const missingPreview = await env.send("b", ROOM_ROUTES.preview, { roomId: "yok-boyle-bir-oda" });
    assert.equal(missingPreview.data.exists, false);

    const publicPreview = await env.send("b", ROOM_ROUTES.preview, { roomId: "oda-1" });
    assert.equal(publicPreview.data.exists, true);
    assert.equal(publicPreview.data.requiresCode, false);
    assert.equal(publicPreview.data.room.name, "Birinci Oda");

    const privateLocked = await env.send("b", ROOM_ROUTES.preview, { roomId: "gizli-oda" });
    assert.equal(privateLocked.data.exists, true);
    assert.equal(privateLocked.data.visibility, "private");
    assert.equal(privateLocked.data.requiresCode, true);
    assert.equal(privateLocked.data.codeValid, false);
    assert.equal(privateLocked.data.room, undefined);

    const privateWrongCode = await env.send("b", ROOM_ROUTES.preview, {
      roomId: "gizli-oda",
      joinCode: "000000",
    });
    assert.equal(privateWrongCode.data.codeValid, false);
    assert.equal(privateWrongCode.data.room, undefined);

    const privateUnlocked = await env.send("b", ROOM_ROUTES.preview, {
      roomId: "gizli-oda",
      joinCode: privCode,
    });
    assert.equal(privateUnlocked.data.codeValid, true);
    assert.equal(privateUnlocked.data.room.name, "Gizli Lab");

    await env.send("a", ROOM_ROUTES.ban, { roomId: "oda-1", clientId: "b" });
    const bannedPreview = await env.send("b", ROOM_ROUTES.preview, { roomId: "oda-1" });
    assert.equal(bannedPreview.data.banned, true);
    assert.equal(bannedPreview.data.room, undefined);
  });

  it("windows chat.history transfers by page and falls back to beforeTimestamp when beforeId does not match", async () => {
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
    assert.equal(page1.ok, true);
    assert.equal(page1.data.hasMore, true);
    assert.deepEqual(
      page1.data.messages.map((m: { id: string }) => m.id),
      ["msg-4", "msg-5", "msg-6"],
    );
    assert.equal(page1.data.transfers.length, 0);

    const page1Msg4Ts = page1.data.messages[0].timestamp as number;
    const page2 = await env.send("a", ROOM_ROUTES.history, {
      roomId: "hist-window",
      limit: 10,
      beforeId: "msg-4",
      beforeTimestamp: page1Msg4Ts,
    });
    assert.equal(page2.ok, true);
    assert.equal(page2.data.hasMore, false);
    assert.deepEqual(
      page2.data.messages.map((m: { id: string }) => m.id),
      ["msg-1", "msg-2", "msg-3"],
    );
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
    assert.equal(fallbackPage.ok, true);
    assert.equal(fallbackPage.data.hasMore, false);
    assert.deepEqual(
      fallbackPage.data.messages.map((m: { id: string }) => m.id),
      ["msg-1", "msg-2", "msg-3"],
    );
    assert.deepEqual(
      fallbackPage.data.transfers.map((t: { transferId: string }) => t.transferId),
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
    const kickRes = await env.send("a", ROOM_ROUTES.kick, {
      roomId: "mod-oda",
      clientId: "b",
    });
    assert.equal(kickRes.ok, true);

    const kickPushesB = env.pushesTo("b").slice(beforeKickCountB);
    const kickMembersPush = kickPushesB.find((p) => p.type === "room.members");
    assert.ok(kickMembersPush);
    assert.equal(
      kickMembersPush.data.members.some((m: { clientId: string }) => m.clientId === "b"),
      false,
    );

    const beforeBanCountC = env.pushesTo("c").length;
    const banRes = await env.send("a", ROOM_ROUTES.ban, {
      roomId: "mod-oda",
      clientId: "c",
    });
    assert.equal(banRes.ok, true);

    const banPushesC = env.pushesTo("c").slice(beforeBanCountC);
    const updatedIdx = banPushesC.findIndex((p) => p.type === "room.updated");
    const membersIdx = banPushesC.findIndex((p) => p.type === "room.members");
    assert.notEqual(updatedIdx, -1);
    assert.notEqual(membersIdx, -1);
    assert.ok(updatedIdx < membersIdx);
    assert.ok(banPushesC[updatedIdx]?.data.room.bannedClientIds.includes("c"));
    assert.equal(
      banPushesC[membersIdx]?.data.members.some((m: { clientId: string }) => m.clientId === "c"),
      false,
    );
  });
});
