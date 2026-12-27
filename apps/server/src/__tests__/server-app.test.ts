import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { access, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { encodeBase64, KeyExchangeOrchestrator } from "@kripto/crypto";
import { PROTOCOL_VERSION } from "@kripto/protocol";
import { WebSocket } from "ws";
import { FILE_ROUTES, FileController } from "../controllers/file-controller.ts";
import { HandshakeController } from "../controllers/handshake-controller.ts";
import { ROOM_ROUTES, RoomController } from "../controllers/room-controller.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { MessageRouter } from "../router/message-router.ts";
import { ServerApp } from "../server-app.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { RoomStore } from "../store/room-store.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import { RequestContext } from "../transport/request-context.ts";
import {
  createTestCipher,
  createTestDeviceIdentity,
  createTestServerIdentity,
  QuietLogger,
} from "./test-helpers.ts";

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) {
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

describe("ServerApp lifecycle, security hardening & cleanup", () => {
  it("fails fast on start() when server cert or private key file is missing", async () => {
    const storageDir = await makeTempDir("kripto-app-failfast-");
    const app = new ServerApp({
      host: "127.0.0.1",
      port: 0,
      storageDir,
      serverCertPath: path.join(storageDir, "missing-cert.json"),
      serverPrivateKeyPath: path.join(storageDir, "missing-key.jwk"),
    });
    await assert.rejects(() => app.start(), /okunamadı/);
  });

  it("sweeps orphaned files on start, tolerates double start, and stops cleanly with open clients", async () => {
    const storageDir = await makeTempDir("kripto-app-lifecycle-");
    const orphanPath = path.join(storageDir, "stale-orphan_old.bin");
    await writeFile(orphanPath, "leftover-bytes");
    const ca = await createTestServerIdentity();

    const app = new ServerApp({
      host: "127.0.0.1",
      port: 0,
      storageDir,
      serverIdentity: ca.serverIdentity,
    });
    await app.start();
    await app.start();

    await assert.rejects(() => access(orphanPath));

    const ws = new WebSocket(
      `ws://127.0.0.1:${app.getBoundPort()}/?clientId=c-stop&name=StopTest`,
    );
    await once(ws, "open");
    const closed = once(ws, "close");

    await app.stop();
    await closed;
  });

  it("aborts active uploads and removes temp files when uploader disconnects", async () => {
    const storageDir = await makeTempDir("kripto-app-disconnect-");
    const ca = await createTestServerIdentity();
    const app = new ServerApp({
      host: "127.0.0.1",
      port: 0,
      storageDir,
      serverIdentity: ca.serverIdentity,
    });
    await app.start();

    const wsA = new WebSocket(
      `ws://127.0.0.1:${app.getBoundPort()}/?clientId=up-a&name=A`,
    );
    const wsB = new WebSocket(
      `ws://127.0.0.1:${app.getBoundPort()}/?clientId=up-b&name=B`,
    );
    await Promise.all([once(wsA, "open"), once(wsB, "open")]);

    try {
      const content = new Uint8Array(128).fill(7);
      const startAck = new Promise<void>((resolve, reject) => {
        wsA.on("message", (raw) => {
          const msg = JSON.parse(raw.toString()) as {
            kind: string;
            re?: string;
            ok?: boolean;
          };
          if (msg.kind === "res" && msg.re === "start-1") {
            if (msg.ok) resolve();
            else reject(new Error("file.start failed"));
          }
        });
      });

      wsA.send(
        JSON.stringify({
          v: PROTOCOL_VERSION,
          kind: "req",
          id: "start-1",
          type: FILE_ROUTES.start,
          ts: Date.now(),
          data: {
            transferId: "tr-disconnect-1",
            to: "up-b",
            fileName: "draft.bin",
            mimeType: "application/octet-stream",
            sizeBytes: content.byteLength,
            totalChunks: 1,
            sha256: sha256(content),
            mode: "INSECURE",
          },
        }),
      );
      await startAck;

      const beforeClose = await readdir(storageDir);
      assert.equal(beforeClose.length, 1);

      const closed = once(wsA, "close");
      wsA.close();
      await closed;

      await new Promise((resolve) => setTimeout(resolve, 60));
      const afterClose = await readdir(storageDir);
      assert.equal(afterClose.length, 0);
    } finally {
      wsA.terminate();
      wsB.terminate();
      await app.stop();
    }
  });

  it("closes superseded socket on reconnect and rejects stale socket dispatch", async () => {
    const storageDir = await makeTempDir("kripto-app-supersede-");
    const ca = await createTestServerIdentity();
    const app = new ServerApp({
      host: "127.0.0.1",
      port: 0,
      storageDir,
      serverIdentity: ca.serverIdentity,
    });
    await app.start();

    const wsOld = new WebSocket(
      `ws://127.0.0.1:${app.getBoundPort()}/?clientId=dup-user&name=Old`,
    );
    await once(wsOld, "open");
    const oldClosed = once(wsOld, "close");

    const wsNew = new WebSocket(
      `ws://127.0.0.1:${app.getBoundPort()}/?clientId=dup-user&name=New`,
    );
    await once(wsNew, "open");
    const [closeCode] = await oldClosed;
    assert.equal(closeCode, 1000);

    const responses: Array<{ ok: boolean; code?: string }> = [];
    const mockSender: PacketSender = {
      sendRes(_s, _re, ok, _data, error) {
        responses.push({ ok, code: error?.code });
      },
      sendPush() {},
    };
    const fakeStaleSocket = { readyState: 1 } as unknown as WebSocket;
    await app.router.dispatch(
      fakeStaleSocket,
      "dup-user",
      Buffer.from(
        JSON.stringify({
          v: PROTOCOL_VERSION,
          kind: "req",
          id: "stale-1",
          type: "room.list",
          ts: Date.now(),
          data: {},
        }),
      ),
      mockSender,
    );
    assert.equal(responses[0]?.ok, false);
    assert.equal(responses[0]?.code, "BAD_FRAME");

    wsNew.terminate();
    await app.stop();
  });

  it("rejects path traversal transferIds in FileStorageService and syncs expired transfers", async () => {
    const storageDir = await makeTempDir("kripto-storage-sec-");
    const storage = new FileStorageService(storageDir);

    for (const maliciousId of ["../evil", "a/b", "a\\b", "..", "."]) {
      await assert.rejects(
        () =>
          storage.initTransfer({
            transferId: maliciousId,
            fileName: "payload.txt",
            mimeType: "text/plain",
            sizeBytes: 10,
            expectedSha256: "a".repeat(64),
          }),
        /Geçersiz transferId/,
      );
    }

    const sessionStore = new SessionStore();
    const logger = new QuietLogger();
    const cipher = createTestCipher();
    const responses: Array<{ ok: boolean; code?: string }> = [];
    const sender: PacketSender = {
      sendRes(_s, _re, ok, _data, error) {
        responses.push({ ok, code: error?.code });
      },
      sendPush() {},
    };
    const sockA = { readyState: 1 } as unknown as WebSocket;
    const sockB = { readyState: 1 } as unknown as WebSocket;
    const sessionA = sessionStore.upsert("a", "A", sockA);
    sessionStore.upsert("b", "B", sockB);
    const idA = await createTestDeviceIdentity();
    sessionA.publicKeyBase64 = idA.publicKeyBase64;

    const relay = new RelayEngine({
      sessionStore,
      cipherEngine: cipher,
      sender,
      logger,
    });
    const fileController = new FileController({
      fileStorage: storage,
      cipherEngine: cipher,
      relayEngine: relay,
      logger,
    });
    const router = new MessageRouter(sessionStore, logger);
    fileController.register(router);

    const bytes = new TextEncoder().encode("expire-me");
    const fileSha = sha256(bytes);
    const dispatch = async (
      from: string,
      socket: WebSocket,
      type: string,
      data: unknown,
    ) => {
      await router.dispatch(
        socket,
        from,
        Buffer.from(
          JSON.stringify({
            v: PROTOCOL_VERSION,
            kind: "req",
            id: `r-${responses.length + 1}`,
            type,
            ts: Date.now(),
            data,
          }),
        ),
        sender,
      );
      return responses.at(-1);
    };

    await dispatch("a", sockA, FILE_ROUTES.start, {
      transferId: "tr-ttl-1",
      to: "b",
      fileName: "ttl.txt",
      mimeType: "text/plain",
      sizeBytes: bytes.byteLength,
      totalChunks: 1,
      sha256: fileSha,
      mode: "INSECURE",
    });
    await dispatch("a", sockA, FILE_ROUTES.chunk, {
      transferId: "tr-ttl-1",
      chunkIndex: 0,
      nonce: null,
      payload: encodeBase64(bytes),
    });
    const authorSig = await idA.signFile({
      transferId: "tr-ttl-1",
      roomId: null,
      from: "a",
      fileName: "ttl.txt",
      mimeType: "text/plain",
      sizeBytes: bytes.byteLength,
      totalChunks: 1,
      sha256: fileSha,
    });
    await dispatch("a", sockA, FILE_ROUTES.end, {
      transferId: "tr-ttl-1",
      senderPublicKeyBase64: idA.publicKeyBase64,
      authorSignatureBase64: authorSig,
    });

    const record = storage.getFileRecord("tr-ttl-1");
    assert.ok(record);
    record.createdAt = new Date(Date.now() - 10_000);
    const expiredIds = await storage.cleanupExpired(5_000);
    assert.deepEqual(expiredIds, ["tr-ttl-1"]);

    fileController.pruneTransfers(expiredIds);
    const downloadAfterExpire = await dispatch(
      "b",
      sockB,
      FILE_ROUTES.download,
      {
        transferId: "tr-ttl-1",
      },
    );
    assert.equal(downloadAfterExpire?.ok, false);
    assert.equal(downloadAfterExpire?.code, "TARGET_NOT_FOUND");
  });

  it("handles room.update visibility transitions, room.destroy, and SECURE set-mode notifications", async () => {
    const sessionStore = new SessionStore();
    const roomStore = new RoomStore();
    const logger = new QuietLogger();
    const cipher = createTestCipher();
    const pushes: Array<{ socket: WebSocket; type: string; data: any }> = [];
    const responses: Array<{ ok: boolean; data?: any; code?: string }> = [];
    const sender: PacketSender = {
      sendRes(_s, _re, ok, data, error) {
        responses.push({ ok, data, code: error?.code });
      },
      sendPush(socket, type, data) {
        pushes.push({ socket, type, data });
      },
    };
    const sockA = { readyState: 1 } as unknown as WebSocket;
    const sockB = { readyState: 1 } as unknown as WebSocket;
    sessionStore.upsert("a", "Owner", sockA);
    sessionStore.upsert("b", "Viewer", sockB);

    const removedRooms: string[] = [];
    const roomController = new RoomController({
      roomStore,
      sessionStore,
      sender,
      cipherEngine: cipher,
      onRoomRemoved: (roomId) => removedRooms.push(roomId),
    });
    const router = new MessageRouter(sessionStore, logger);
    roomController.register(router);

    const send = async (
      from: string,
      socket: WebSocket,
      type: string,
      data: unknown,
    ) => {
      await router.dispatch(
        socket,
        from,
        Buffer.from(
          JSON.stringify({
            v: PROTOCOL_VERSION,
            kind: "req",
            id: `u-${responses.length + 1}`,
            type,
            ts: Date.now(),
            data,
          }),
        ),
        sender,
      );
      return responses.at(-1);
    };

    await send("a", sockA, ROOM_ROUTES.create, {
      id: "vis-room",
      name: "Görünürlük Odası",
      visibility: "public",
      mode: "SECURE",
    });

    const toPrivate = await send("a", sockA, ROOM_ROUTES.update, {
      roomId: "vis-room",
      visibility: "private",
    });
    assert.equal(toPrivate?.ok, true);
    assert.match(toPrivate?.data.room.joinCode, /^\d{6}$/);

    const pushToB = pushes
      .filter((p) => p.socket === sockB && p.type === "room.updated")
      .at(-1);
    assert.equal(pushToB?.data.room.visibility, "private");
    assert.equal(pushToB?.data.room.joinCode, undefined);

    const toPublic = await send("a", sockA, ROOM_ROUTES.update, {
      roomId: "vis-room",
      visibility: "public",
    });
    assert.equal(toPublic?.ok, true);
    assert.equal(roomStore.getRoom("vis-room")?.joinCodes.length, 0);

    const destroyRes = await send("a", sockA, ROOM_ROUTES.destroy, {
      roomId: "vis-room",
      reason: "Test sonlandırma",
    });
    assert.equal(destroyRes?.ok, true);
    assert.deepEqual(removedRooms, ["vis-room"]);

    // Expiring a room triggers onRoomRemoved as well
    await send("a", sockA, ROOM_ROUTES.create, {
      id: "expire-room",
      name: "Süreli Oda",
      visibility: "public",
      mode: "INSECURE",
      ttlMs: 1_000,
    });
    const expRoom = roomStore.getRoom("expire-room")!;
    expRoom.expiresAt = Date.now() - 1;
    roomController.cleanupExpiredRooms();
    assert.deepEqual(removedRooms, ["vis-room", "expire-room"]);

    const ca = await createTestServerIdentity();
    const securityEvents: string[] = [];
    const hsController = new HandshakeController({
      sessionStore,
      kxOrchestrator: new KeyExchangeOrchestrator(),
      serverIdentity: ca.serverIdentity,
      logger,
      onSecurityChanged: (clientId) => securityEvents.push(clientId),
    });
    const sessionA = sessionStore.get("a")!;
    // No-op transitions (no active session key before or after) emit 0 broadcasts
    hsController.handleSetMode(
      new RequestContext({
        clientId: "a",
        socket: sockA,
        session: sessionA,
        reqId: "m1",
        sender,
      }),
      { mode: "SECURE" },
    );
    hsController.handleSetMode(
      new RequestContext({
        clientId: "a",
        socket: sockA,
        session: sessionA,
        reqId: "m2",
        sender,
      }),
      { mode: "INSECURE" },
    );
    assert.deepEqual(securityEvents, []);

    // Downgrading an established SECURE session to INSECURE emits 1 broadcast
    sessionStore.setSecurityContext("a", "SECURE", "ECDH", new Uint8Array(16).fill(1));
    hsController.handleSetMode(
      new RequestContext({
        clientId: "a",
        socket: sockA,
        session: sessionA,
        reqId: "m3",
        sender,
      }),
      { mode: "INSECURE" },
    );
    assert.deepEqual(securityEvents, ["a"]);
  });
});
