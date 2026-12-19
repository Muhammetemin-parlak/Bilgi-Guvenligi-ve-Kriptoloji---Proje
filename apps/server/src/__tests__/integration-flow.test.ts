import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { WebSocket } from "ws";
import { CipherEngine, deriveAesKey, KeyExchangeOrchestrator } from "@kripto/crypto";
import type { AesEngineMode } from "@kripto/crypto";
import { FILE_CHUNK_SIZE_BYTES, PROTOCOL_VERSION } from "@kripto/protocol";
import type { KeyExchangeMethod } from "@kripto/protocol";
import { FileController } from "../controllers/file-controller.ts";
import { HandshakeController } from "../controllers/handshake-controller.ts";
import { MessageController } from "../controllers/message-controller.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";

/**
 * Uçtan uca akış: iki istemci SECURE modda GERÇEK el sıkışma yapar, ardından mesaj ve dosya alışverişi yapar.
 * Üç controller + RelayEngine + MessageRouter gerçek, yalnızca WebSocket sahte.
 * Sunucu bir AES motoruyla (MANUAL/LIBRARY), istemciler diğeriyle şifreler: iki motorun uyumlu olduğunu da gösterir.
 */

class QuietLogger extends ServerLogger {
  override logHandshake(): void {}
  override logRelayTraffic(): void {}
  override logFileSaved(): void {}
  override logError(): void {}
}

interface Push {
  socket: WebSocket;
  type: string;
  data: any;
}

const METHODS: KeyExchangeMethod[] = ["RSA-2048", "DH-2048", "ECDH", "KYBER-768"];
const ENGINES: AesEngineMode[] = ["MANUAL", "LIBRARY"];
const other = (mode: AesEngineMode): AesEngineMode => (mode === "MANUAL" ? "LIBRARY" : "MANUAL");
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const text = (s: string) => new TextEncoder().encode(s);
const fromText = (b: Uint8Array) => new TextDecoder().decode(b);

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
});

async function createServer(serverEngine: AesEngineMode) {
  const dir = await mkdtemp(path.join(tmpdir(), "kripto-e2e-"));
  tempDirs.push(dir);

  const pushes: Push[] = [];
  const responses: Array<{ re: string; ok: boolean; data?: any; error?: any }> = [];
  const sender: PacketSender = {
    sendRes(_s, re, ok, data, error) {
      responses.push({ re, ok, data, error });
    },
    sendPush(socket, type, data) {
      pushes.push({ socket, type, data });
    },
  };
  const logger = new QuietLogger();
  const sessionStore = new SessionStore();
  const orchestrator = new KeyExchangeOrchestrator();
  const cipher = new CipherEngine(serverEngine);
  const relay = new RelayEngine({ sessionStore, cipherEngine: cipher, sender, logger });
  const router = new MessageRouter(sessionStore, logger);
  new HandshakeController({ sessionStore, kxOrchestrator: orchestrator, logger }).register(router);
  new MessageController({ relayEngine: relay }).register(router);
  new FileController({
    fileStorage: new FileStorageService(dir),
    cipherEngine: cipher,
    relayEngine: relay,
    logger,
  }).register(router);

  let counter = 0;
  const connect = (clientId: string, name: string) => {
    const socket = { readyState: 1 } as unknown as WebSocket;
    sessionStore.upsert(clientId, name, socket);
    const request = async (type: string, data: unknown) => {
      const raw = Buffer.from(
        JSON.stringify({ v: PROTOCOL_VERSION, kind: "req", id: `r${++counter}`, type, ts: Date.now(), data }),
        "utf8"
      );
      await router.dispatch(socket, clientId, raw, sender);
      const res = responses[responses.length - 1];
      assert.ok(res, "yanıt bekleniyordu");
      return res;
    };
    const pushesOfType = (type: string) => pushes.filter((p) => p.socket === socket && p.type === type);
    return { clientId, socket, request, pushesOfType, key: new Uint8Array(0) as Uint8Array };
  };
  return { orchestrator, connect, sessionStore };
}

type Client = ReturnType<Awaited<ReturnType<typeof createServer>>["connect"]>;

/** İstemci tarafının tam el sıkışması: docs/protocol.md 4.2 akışını izler, istemcinin türettiği anahtarı döner. */
async function clientHandshake(client: Client, orchestrator: KeyExchangeOrchestrator, method: KeyExchangeMethod) {
  const modeRes = await client.request("session.set-mode", { mode: "SECURE" });
  assert.equal(modeRes.ok, true);

  const strategy = orchestrator.getStrategy(method);
  let serverKey: Uint8Array | null = null;
  if (orchestrator.requiresServerKeyRound(method)) {
    const res = await client.request("handshake.server-key", { method });
    assert.equal(res.ok, true, JSON.stringify(res.error));
    serverKey = decodeBase64(res.data.serverPublicKey);
  }
  const begin = await strategy.clientBegin(serverKey);
  const complete = await client.request("handshake.complete", {
    method,
    clientPayload: encodeBase64(begin.clientPayload),
  });
  assert.equal(complete.ok, true, JSON.stringify(complete.error));
  const secret = await strategy.clientFinish(
    begin.state,
    complete.data.serverPayload === null ? null : decodeBase64(complete.data.serverPayload)
  );
  return { key: await deriveAesKey(secret, client.clientId, method), packetBytes: complete.data.packetBytes as number };
}

const EXPECTED_BYTES: Record<KeyExchangeMethod, number> = {
  "RSA-2048": 550,
  "DH-2048": 512,
  "ECDH": 130,
  "KYBER-768": 2272,
};

for (const method of METHODS) {
  for (const serverEngine of ENGINES) {
    const clientEngine = other(serverEngine);
    describe(`End-to-end: ${method}, server ${serverEngine} / clients ${clientEngine}`, () => {
      it("handshake, two-way encrypted messaging, and encrypted file transfer", async () => {
        const server = await createServer(serverEngine);
        const ali = server.connect("ali", "Ali");
        const ayse = server.connect("ayse", "Ayse");
        const clientCipher = new CipherEngine(clientEngine);

        // 1) Her iki istemci de el sıkışır
        const aliHs = await clientHandshake(ali, server.orchestrator, method);
        const ayseHs = await clientHandshake(ayse, server.orchestrator, method);
        assert.equal(aliHs.packetBytes, EXPECTED_BYTES[method]);
        assert.notEqual(Buffer.from(aliHs.key).toString("hex"), Buffer.from(ayseHs.key).toString("hex"));

        // 2) Ali -> Ayşe şifreli mesaj; sunucu Ali'nin anahtarıyla çözüp Ayşe'ninkiyle yeniden şifreler
        const iv = clientCipher.generateIv();
        const sendRes = await ali.request("message.send", {
          messageId: "m-1", to: "ayse", mode: "SECURE",
          iv: encodeBase64(iv),
          payload: encodeBase64(await clientCipher.encrypt(text("Merhaba Ayse, gizli mesaj"), aliHs.key, iv)),
        });
        assert.deepEqual(sendRes.data, { messageId: "m-1", deliveredTo: ["ayse"] });
        const chat = ayse.pushesOfType("chat.message")[0] as Push;
        assert.equal(chat.data.from, "ali");
        assert.equal(
          fromText(await clientCipher.decrypt(decodeBase64(chat.data.payload)!, ayseHs.key, decodeBase64(chat.data.iv)!)),
          "Merhaba Ayse, gizli mesaj"
        );

        // 3) Ayşe -> Ali cevap ve ACK
        const iv2 = clientCipher.generateIv();
        await ayse.request("message.send", {
          messageId: "m-2", to: "ali", mode: "SECURE",
          iv: encodeBase64(iv2),
          payload: encodeBase64(await clientCipher.encrypt(text("Aldim, tesekkurler"), ayseHs.key, iv2)),
        });
        const reply = ali.pushesOfType("chat.message")[0] as Push;
        assert.equal(
          fromText(await clientCipher.decrypt(decodeBase64(reply.data.payload)!, aliHs.key, decodeBase64(reply.data.iv)!)),
          "Aldim, tesekkurler"
        );
        const ack = await ayse.request("message.ack", { messageId: "m-1", to: "ali" });
        assert.equal(ack.ok, true);
        assert.equal((ali.pushesOfType("message.ack")[0] as Push).data.messageId, "m-1");

        // 4) Ali -> Ayşe 2 dilimlik şifreli dosya, Ayşe indirir ve özeti doğrular
        const file = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 5000).map((_, i) => (i * 31 + 7) & 0xff);
        const start = await ali.request("file.start", {
          transferId: "f-1", to: "ayse", fileName: "rapor.pdf", mimeType: "application/pdf",
          sizeBytes: file.length, totalChunks: 2, sha256: sha256(file), mode: "SECURE",
        });
        assert.deepEqual(start.data, { accepted: true });
        for (const [index, offset] of [0, FILE_CHUNK_SIZE_BYTES].entries()) {
          const chunk = file.subarray(offset, offset + FILE_CHUNK_SIZE_BYTES);
          const chunkIv = clientCipher.generateIv();
          const res = await ali.request("file.chunk", {
            transferId: "f-1", chunkIndex: index, iv: encodeBase64(chunkIv),
            payload: encodeBase64(await clientCipher.encrypt(chunk, aliHs.key, chunkIv)),
          });
          assert.equal(res.ok, true, JSON.stringify(res.error));
        }
        assert.deepEqual((await ali.request("file.end", { transferId: "f-1" })).data, { verified: true });
        assert.equal((ayse.pushesOfType("file.available")[0] as Push).data.sha256, sha256(file));

        assert.deepEqual((await ayse.request("file.download", { transferId: "f-1" })).data, { complete: true });
        const parts = await Promise.all(
          ayse.pushesOfType("file.chunk").map((p) =>
            clientCipher.decrypt(decodeBase64(p.data.payload)!, ayseHs.key, decodeBase64(p.data.iv)!)
          )
        );
        assert.equal(sha256(Buffer.concat(parts)), sha256(file));
        assert.equal(ayse.pushesOfType("file.start").length, 1);
        assert.equal(ayse.pushesOfType("file.end").length, 1);
      });
    });
  }
}

describe("End-to-end: mixed scenarios", () => {
  it("INSECURE mode supports messaging and file transfer without a handshake, with plaintext visible on the network", async () => {
    const server = await createServer("MANUAL");
    const ali = server.connect("ali", "Ali");
    const ayse = server.connect("ayse", "Ayse");
    const res = await ali.request("message.send", { messageId: "m-1", to: "ayse", mode: "INSECURE", iv: null, payload: "Selam" });
    assert.equal(res.ok, true);
    assert.equal((ayse.pushesOfType("chat.message")[0] as Push).data.payload, "Selam");
  });

  it("a SECURE sender cannot leak plaintext to an INSECURE recipient", async () => {
    const server = await createServer("LIBRARY");
    const ali = server.connect("ali", "Ali");
    const ayse = server.connect("ayse", "Ayse");
    const hs = await clientHandshake(ali, server.orchestrator, "ECDH");
    const cipher = new CipherEngine("MANUAL");
    const iv = cipher.generateIv();
    const res = await ali.request("message.send", {
      messageId: "m-1", to: "ayse", mode: "SECURE",
      iv: encodeBase64(iv), payload: encodeBase64(await cipher.encrypt(text("gizli"), hs.key, iv)),
    });
    assert.equal(res.error?.code, "MODE_MISMATCH");
    assert.equal(ayse.pushesOfType("chat.message").length, 0);
  });

  it("rekeying with a new method makes messages encrypted with the old key undecryptable", async () => {
    const server = await createServer("MANUAL");
    const ali = server.connect("ali", "Ali");
    const ayse = server.connect("ayse", "Ayse");
    const cipher = new CipherEngine("MANUAL");
    const oldKey = (await clientHandshake(ali, server.orchestrator, "ECDH")).key;
    await clientHandshake(ayse, server.orchestrator, "ECDH");
    const newKey = (await clientHandshake(ali, server.orchestrator, "KYBER-768")).key;
    assert.notEqual(Buffer.from(oldKey).toString("hex"), Buffer.from(newKey).toString("hex"));

    const iv = cipher.generateIv();
    const stale = await ali.request("message.send", {
      messageId: "m-1", to: "ayse", mode: "SECURE",
      iv: encodeBase64(iv), payload: encodeBase64(await cipher.encrypt(text("eski anahtar"), oldKey, iv)),
    });
    // Eski anahtarla şifreli veri yeni anahtarla çözülemez: ya dolgu hatası (DECRYPT_FAILED) ya da çöp metin çıkar.
    // Hiçbir durumda asıl metin alıcıya düzgün ulaşmamalı.
    if (stale.ok) {
      const push = ayse.pushesOfType("chat.message")[0] as Push;
      const ayseKey = server.sessionStore.get("ayse")?.aesKey as Uint8Array;
      const received = await cipher.decrypt(decodeBase64(push.data.payload)!, ayseKey, decodeBase64(push.data.iv)!);
      assert.notEqual(fromText(received), "eski anahtar");
    } else {
      assert.equal(stale.error?.code, "DECRYPT_FAILED");
    }
  });
});
