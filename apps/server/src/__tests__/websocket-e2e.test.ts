import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { KeyExchangeOrchestrator } from "@kripto/crypto";
import {
  buildFileChunkAad,
  buildMessageAad,
  FILE_CHUNK_SIZE_BYTES,
  PROTOCOL_VERSION,
} from "@kripto/protocol";
import type { KeyExchangeMethod } from "@kripto/protocol";
import { WebSocket } from "ws";
import { registerCryptoRoutes } from "../controllers/register-controllers.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { WebCryptoGcmCipher } from "../core/gcm-cipher.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { SessionStore } from "../store/session-store.ts";
import { SocketGateway } from "../transport/socket-gateway.ts";
import {
  createTestDeviceIdentity,
  createTestServerIdentity,
  deriveTestSessionKey,
  makeHandshakeNonce,
} from "./test-helpers.ts";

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
    this.socket.send(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        kind: "req",
        id,
        type,
        ts: Date.now(),
        data,
      }),
    );
    return this.waitFor(
      () => this.frames.find((f) => f.kind === "res" && f.re === id),
      `${type} yanıtı`,
    );
  }

  public async push(type: string, nth = 0): Promise<Frame> {
    return this.waitFor(
      () => this.frames.filter((f) => f.kind === "push" && f.type === type)[nth],
      `${type} push'u`,
    );
  }

  public pushes(type: string): Frame[] {
    return this.frames.filter((f) => f.kind === "push" && f.type === type);
  }
}

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const text = (s: string) => new TextEncoder().encode(s);
const fromText = (b: Uint8Array) => new TextDecoder().decode(b);

const port = 20000 + Math.floor(Math.random() * 20000);
let gateway: SocketGateway;
let storageDir: string;
let sessionStore: SessionStore;
const orchestrator = new KeyExchangeOrchestrator();

before(async () => {
  storageDir = await mkdtemp(path.join(tmpdir(), "kripto-ws-e2e-"));
  const logger = new QuietLogger();
  sessionStore = new SessionStore();
  const router = new MessageRouter(sessionStore, logger);
  gateway = new SocketGateway(sessionStore, router, logger);
  const ca = await createTestServerIdentity();
  registerCryptoRoutes({
    router,
    sessionStore,
    fileStorage: new FileStorageService(storageDir),
    sender: gateway,
    logger,
    serverIdentity: ca.serverIdentity,
  });
  await gateway.listen(port, "127.0.0.1");
});

after(async () => {
  await gateway.close();
  await rm(storageDir, { recursive: true, force: true });
});

async function connect(clientId: string, name: string): Promise<TestClient> {
  const client = new TestClient(
    `ws://127.0.0.1:${port}/?clientId=${clientId}&name=${name}`,
  );
  await client.opened();
  return client;
}

async function handshake(
  client: TestClient,
  clientId: string,
  method: KeyExchangeMethod,
): Promise<Uint8Array> {
  assert.equal(
    (await client.request("session.set-mode", { mode: "SECURE" })).ok,
    true,
  );
  const strategy = orchestrator.getStrategy(method);
  const clientNonce = makeHandshakeNonce();
  let serverKey: Uint8Array | null = null;
  if (orchestrator.requiresServerKeyRound(method)) {
    const res = await client.request("handshake.server-key", {
      method,
      clientNonce,
    });
    assert.equal(res.ok, true, JSON.stringify(res.error));
    serverKey = decodeBase64(res.data.serverPublicKey);
  }
  const begin = await strategy.clientBegin(serverKey);
  const complete = await client.request("handshake.complete", {
    method,
    clientPayload: encodeBase64(begin.clientPayload),
    clientNonce,
  });
  assert.equal(complete.ok, true, JSON.stringify(complete.error));
  const secret = await strategy.clientFinish(
    begin.state,
    complete.data.serverPayload === null
      ? null
      : decodeBase64(complete.data.serverPayload),
  );
  return deriveTestSessionKey(
    secret,
    clientId,
    method,
    clientNonce,
    complete.data.serverNonce,
  );
}

for (const method of ["ECDH", "KYBER-768"] as KeyExchangeMethod[]) {
  describe(`Real WebSocket (Phase 1-3): ${method}`, () => {
    it("signed handshake, GCM+AAD+seq messaging, and signed file transfer work end-to-end", async () => {
      const id1 = `ali-${method}`;
      const id2 = `ayse-${method}`;
      const ali = await connect(id1, "Ali");
      const ayse = await connect(id2, "Ayse");
      try {
        const cipher = new WebCryptoGcmCipher();
        const aliId = await createTestDeviceIdentity();
        sessionStore.get(id1)!.publicKeyBase64 = aliId.publicKeyBase64;

        const aliKey = await handshake(ali, id1, method);
        const ayseKey = await handshake(ayse, id2, method);

        const ids = (await ayse.push("clients.list")).data.clients.map(
          (c: { clientId: string }) => c.clientId,
        );
        assert.ok(ids.includes(id1) && ids.includes(id2));

        // Encrypted message (seq 0)
        const msgNonce = cipher.generateNonce();
        const sent = await ali.request("message.send", {
          messageId: "m-1",
          to: id2,
          mode: "SECURE",
          nonce: encodeBase64(msgNonce),
          seq: 0,
          payload: encodeBase64(
            await cipher.encrypt(
              text("Gercek soket uzerinden merhaba"),
              aliKey,
              msgNonce,
              buildMessageAad({
                messageId: "m-1",
                roomId: null,
                from: id1,
                mode: "SECURE",
                seq: 0,
              }),
            ),
          ),
        });
        assert.deepEqual(sent.data, { messageId: "m-1", deliveredTo: [id2] });
        const chat = await ayse.push("chat.message");
        assert.equal(
          fromText(
            await cipher.decrypt(
              decodeBase64(chat.data.payload)!,
              ayseKey,
              decodeBase64(chat.data.nonce)!,
              buildMessageAad({
                messageId: "m-1",
                roomId: null,
                from: id1,
                mode: "SECURE",
                seq: chat.data.seq,
              }),
            ),
          ),
          "Gercek soket uzerinden merhaba",
        );

        // Signed encrypted 2-chunk file (Ali seq 1, 2)
        const file = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 3000).map(
          (_, i) => (i * 13 + 5) & 0xff,
        );
        const fileSha = sha256(file);
        assert.equal(
          (
            await ali.request("file.start", {
              transferId: `f-${method}`,
              to: id2,
              fileName: "rapor.pdf",
              mimeType: "application/pdf",
              sizeBytes: file.length,
              totalChunks: 2,
              sha256: fileSha,
              mode: "SECURE",
            })
          ).ok,
          true,
        );
        for (const [index, offset] of [0, FILE_CHUNK_SIZE_BYTES].entries()) {
          const chunkNonce = cipher.generateNonce();
          const seq = 1 + index;
          const res = await ali.request("file.chunk", {
            transferId: `f-${method}`,
            chunkIndex: index,
            nonce: encodeBase64(chunkNonce),
            seq,
            payload: encodeBase64(
              await cipher.encrypt(
                file.subarray(offset, offset + FILE_CHUNK_SIZE_BYTES),
                aliKey,
                chunkNonce,
                buildFileChunkAad({
                  transferId: `f-${method}`,
                  chunkIndex: index,
                  roomId: null,
                  seq,
                }),
              ),
            ),
          });
          assert.equal(res.ok, true, JSON.stringify(res.error));
        }
        const authorSig = await aliId.signFile({
          transferId: `f-${method}`,
          roomId: null,
          from: id1,
          fileName: "rapor.pdf",
          mimeType: "application/pdf",
          sizeBytes: file.length,
          totalChunks: 2,
          sha256: fileSha,
        });
        assert.deepEqual(
          (
            await ali.request("file.end", {
              transferId: `f-${method}`,
              senderPublicKeyBase64: aliId.publicKeyBase64,
              authorSignatureBase64: authorSig,
            })
          ).data,
          { verified: true },
        );
        assert.equal(
          (await ayse.push("file.available")).data.fileName,
          "rapor.pdf",
        );

        assert.deepEqual(
          (await ayse.request("file.download", { transferId: `f-${method}` }))
            .data,
          { complete: true },
        );
        await ayse.push("file.end");
        const parts = await Promise.all(
          ayse.pushes("file.chunk").map((p) =>
            cipher.decrypt(
              decodeBase64(p.data.payload)!,
              ayseKey,
              decodeBase64(p.data.nonce)!,
              buildFileChunkAad({
                transferId: `f-${method}`,
                chunkIndex: p.data.chunkIndex,
                roomId: null,
                seq: p.data.seq,
              }),
            ),
          ),
        );
        assert.equal(sha256(Buffer.concat(parts)), fileSha);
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
      assert.equal(
        (await client.request("yok.komut", {})).error?.code,
        "UNKNOWN_TYPE",
      );
      assert.equal(
        (await client.request("message.send", { messageId: "" })).error?.code,
        "INVALID_PAYLOAD",
      );
    } finally {
      client.close();
    }
  });
});
