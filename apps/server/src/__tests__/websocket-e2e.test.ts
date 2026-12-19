import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { CipherEngine, deriveAesKey, KeyExchangeOrchestrator } from "@kripto/crypto";
import { FILE_CHUNK_SIZE_BYTES, PROTOCOL_VERSION } from "@kripto/protocol";
import type { KeyExchangeMethod } from "@kripto/protocol";
import { registerCryptoRoutes } from "../controllers/register-controllers.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { SessionStore } from "../store/session-store.ts";
import { SocketGateway } from "../transport/socket-gateway.ts";

/**
 * GERÇEK WebSocket üzerinden uçtan uca test: SocketGateway + MessageRouter + 3 controller + RelayEngine,
 * iki `ws` istemcisi. (Muhammet'in ServerApp'i yerine aynı bileşenleri aynı sırayla kurar.)
 */

class QuietLogger extends ServerLogger {
  override logConnection(): void {}
  override logHandshake(): void {}
  override logRelayTraffic(): void {}
  override logFileSaved(): void {}
}

interface Frame {
  kind: "res" | "push";
  re?: string;
  ok?: boolean;
  type?: string;
  data?: any;
  error?: { code: string; message: string };
}

class TestClient {
  public readonly frames: Frame[] = [];
  private readonly socket: WebSocket;
  private counter = 0;
  private waiters: Array<() => void> = [];

  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.on("message", (raw) => {
      this.frames.push(JSON.parse(raw.toString()) as Frame);
      for (const wake of this.waiters.splice(0)) wake();
    });
  }

  public opened(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket.once("open", () => resolve());
      this.socket.once("error", reject);
    });
  }

  public close(): void {
    this.socket.close();
  }

  private async waitFor<T>(find: () => T | undefined, what: string): Promise<T> {
    const deadline = Date.now() + 5000;
    for (;;) {
      const found = find();
      if (found !== undefined) return found;
      if (Date.now() > deadline) throw new Error(`Zaman aşımı: ${what}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }

  public async request(type: string, data: unknown): Promise<Frame> {
    const id = `q${++this.counter}`;
    this.socket.send(JSON.stringify({ v: PROTOCOL_VERSION, kind: "req", id, type, ts: Date.now(), data }));
    return this.waitFor(() => this.frames.find((f) => f.kind === "res" && f.re === id), `${type} yanıtı`);
  }

  public async push(type: string, nth = 0): Promise<Frame> {
    return this.waitFor(() => this.frames.filter((f) => f.kind === "push" && f.type === type)[nth], `${type} push'u`);
  }

  public pushes(type: string): Frame[] {
    return this.frames.filter((f) => f.kind === "push" && f.type === type);
  }
}

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const text = (s: string) => new TextEncoder().encode(s);
const fromText = (b: Uint8Array) => new TextDecoder().decode(b);

const port = 20000 + Math.floor(Math.random() * 20000);
let gateway: SocketGateway;
let storageDir: string;
const orchestrator = new KeyExchangeOrchestrator();

before(async () => {
  storageDir = await mkdtemp(path.join(tmpdir(), "kripto-ws-e2e-"));
  const logger = new QuietLogger();
  const sessionStore = new SessionStore();
  const router = new MessageRouter(sessionStore, logger);
  gateway = new SocketGateway(sessionStore, router, logger);
  registerCryptoRoutes({
    router,
    sessionStore,
    fileStorage: new FileStorageService(storageDir),
    sender: gateway,
    logger,
  });
  await gateway.listen(port, "127.0.0.1");
});

after(async () => {
  await gateway.close();
  await rm(storageDir, { recursive: true, force: true });
});

async function connect(clientId: string, name: string): Promise<TestClient> {
  const client = new TestClient(`ws://127.0.0.1:${port}/?clientId=${clientId}&name=${name}`);
  await client.opened();
  return client;
}

async function handshake(client: TestClient, clientId: string, method: KeyExchangeMethod): Promise<Uint8Array> {
  assert.equal((await client.request("session.set-mode", { mode: "SECURE" })).ok, true);
  const strategy = orchestrator.getStrategy(method);
  let serverKey: Uint8Array | null = null;
  if (orchestrator.requiresServerKeyRound(method)) {
    const res = await client.request("handshake.server-key", { method });
    assert.equal(res.ok, true, JSON.stringify(res.error));
    serverKey = decodeBase64(res.data.serverPublicKey);
  }
  const begin = await strategy.clientBegin(serverKey);
  const complete = await client.request("handshake.complete", { method, clientPayload: encodeBase64(begin.clientPayload) });
  assert.equal(complete.ok, true, JSON.stringify(complete.error));
  const secret = await strategy.clientFinish(begin.state, complete.data.serverPayload === null ? null : decodeBase64(complete.data.serverPayload));
  return deriveAesKey(secret, clientId, method);
}

for (const method of ["ECDH", "KYBER-768"] as KeyExchangeMethod[]) {
  describe(`Real WebSocket: ${method}`, () => {
    it("handshake, encrypted messaging, and encrypted file transfer work between two real clients", async () => {
      const id1 = `ali-${method}`;
      const id2 = `ayse-${method}`;
      const ali = await connect(id1, "Ali");
      const ayse = await connect(id2, "Ayse");
      try {
        const cipher = new CipherEngine("MANUAL");
        const aliKey = await handshake(ali, id1, method);
        const ayseKey = await handshake(ayse, id2, method);

        // Bağlantı bildirimi: Ayşe bağlandığında listede Ali de vardır.
        const ids = (await ayse.push("clients.list")).data.clients.map((c: { clientId: string }) => c.clientId);
        assert.ok(ids.includes(id1) && ids.includes(id2));

        // Şifreli mesaj
        const iv = cipher.generateIv();
        const sent = await ali.request("message.send", {
          messageId: "m-1", to: id2, mode: "SECURE",
          iv: encodeBase64(iv), payload: encodeBase64(await cipher.encrypt(text("Gercek soket uzerinden merhaba"), aliKey, iv)),
        });
        assert.deepEqual(sent.data, { messageId: "m-1", deliveredTo: [id2] });
        const chat = await ayse.push("chat.message");
        assert.equal(
          fromText(await cipher.decrypt(decodeBase64(chat.data.payload)!, ayseKey, decodeBase64(chat.data.iv)!)),
          "Gercek soket uzerinden merhaba"
        );

        // Şifreli dosya (2 dilim)
        const file = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 3000).map((_, i) => (i * 13 + 5) & 0xff);
        assert.equal(
          (await ali.request("file.start", {
            transferId: `f-${method}`, to: id2, fileName: "rapor.pdf", mimeType: "application/pdf",
            sizeBytes: file.length, totalChunks: 2, sha256: sha256(file), mode: "SECURE",
          })).ok,
          true
        );
        for (const [index, offset] of [0, FILE_CHUNK_SIZE_BYTES].entries()) {
          const chunkIv = cipher.generateIv();
          const res = await ali.request("file.chunk", {
            transferId: `f-${method}`, chunkIndex: index, iv: encodeBase64(chunkIv),
            payload: encodeBase64(await cipher.encrypt(file.subarray(offset, offset + FILE_CHUNK_SIZE_BYTES), aliKey, chunkIv)),
          });
          assert.equal(res.ok, true, JSON.stringify(res.error));
        }
        assert.deepEqual((await ali.request("file.end", { transferId: `f-${method}` })).data, { verified: true });
        assert.equal((await ayse.push("file.available")).data.fileName, "rapor.pdf");

        assert.deepEqual((await ayse.request("file.download", { transferId: `f-${method}` })).data, { complete: true });
        await ayse.push("file.end");
        const parts = await Promise.all(
          ayse.pushes("file.chunk").map((p) =>
            cipher.decrypt(decodeBase64(p.data.payload)!, ayseKey, decodeBase64(p.data.iv)!)
          )
        );
        assert.equal(sha256(Buffer.concat(parts)), sha256(file));
      } finally {
        ali.close();
        ayse.close();
      }
    });
  });
}

describe("Real WebSocket: error path", () => {
  it("returns UNKNOWN_TYPE for unknown commands and INVALID_PAYLOAD for invalid data", async () => {
    const client = await connect("hata-1", "Hata");
    try {
      assert.equal((await client.request("yok.komut", {})).error?.code, "UNKNOWN_TYPE");
      assert.equal((await client.request("message.send", { messageId: "" })).error?.code, "INVALID_PAYLOAD");
    } finally {
      client.close();
    }
  });
});
