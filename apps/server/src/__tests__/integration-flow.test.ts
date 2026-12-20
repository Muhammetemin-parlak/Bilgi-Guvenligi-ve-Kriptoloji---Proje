import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { KeyExchangeOrchestrator } from "@kripto/crypto";
import {
  buildFileChunkAad,
  buildMessageAad,
  FILE_CHUNK_SIZE_BYTES,
  PROTOCOL_VERSION,
} from "@kripto/protocol";
import type { KeyExchangeMethod } from "@kripto/protocol";
import type { WebSocket } from "ws";
import { FileController } from "../controllers/file-controller.ts";
import { HandshakeController } from "../controllers/handshake-controller.ts";
import { MessageController } from "../controllers/message-controller.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { WebCryptoGcmCipher } from "../core/gcm-cipher.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { FileStorageService } from "../store/file-storage-service.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import {
  createTestDeviceIdentity,
  createTestServerIdentity,
  deriveTestSessionKey,
  makeHandshakeNonce,
} from "./test-helpers.ts";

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

const METHODS: KeyExchangeMethod[] = [
  "RSA-2048",
  "DH-2048",
  "ECDH",
  "KYBER-768",
];
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const text = (s: string) => new TextEncoder().encode(s);
const fromText = (b: Uint8Array) => new TextDecoder().decode(b);

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
});

async function createServer() {
  const dir = await mkdtemp(path.join(tmpdir(), "kripto-e2e-"));
  tempDirs.push(dir);

  const pushes: Push[] = [];
  const responses: Array<{ re: string; ok: boolean; data?: any; error?: any }> =
    [];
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
  const ca = await createTestServerIdentity();
  const cipher = new WebCryptoGcmCipher();
  const relay = new RelayEngine({
    sessionStore,
    cipherEngine: cipher,
    sender,
    logger,
  });
  const router = new MessageRouter(sessionStore, logger);
  new HandshakeController({
    sessionStore,
    kxOrchestrator: orchestrator,
    serverIdentity: ca.serverIdentity,
    logger,
  }).register(router);
  new MessageController({ relayEngine: relay }).register(router);
  new FileController({
    fileStorage: new FileStorageService(dir),
    cipherEngine: cipher,
    relayEngine: relay,
    logger,
  }).register(router);

  let counter = 0;
  const connect = async (clientId: string, name: string) => {
    const socket = { readyState: 1 } as unknown as WebSocket;
    const session = sessionStore.upsert(clientId, name, socket);
    const identity = await createTestDeviceIdentity();
    session.publicKeyBase64 = identity.publicKeyBase64;
    const request = async (type: string, data: unknown) => {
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
      await router.dispatch(socket, clientId, raw, sender);
      const res = responses[responses.length - 1];
      assert.ok(res, "yanıt bekleniyordu");
      return res;
    };
    const pushesOfType = (type: string) =>
      pushes.filter((p) => p.socket === socket && p.type === type);
    return {
      clientId,
      socket,
      identity,
      request,
      pushesOfType,
    };
  };
  return { orchestrator, connect, sessionStore, cipher };
}

type Client = Awaited<
  ReturnType<Awaited<ReturnType<typeof createServer>>["connect"]>
>;

async function clientHandshake(
  client: Client,
  orchestrator: KeyExchangeOrchestrator,
  method: KeyExchangeMethod,
) {
  const modeRes = await client.request("session.set-mode", { mode: "SECURE" });
  assert.equal(modeRes.ok, true);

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
  return {
    key: await deriveTestSessionKey(
      secret,
      client.clientId,
      method,
      clientNonce,
      complete.data.serverNonce,
    ),
    packetBytes: complete.data.packetBytes as number,
  };
}

const EXPECTED_BYTES: Record<KeyExchangeMethod, number> = {
  "RSA-2048": 550,
  "DH-2048": 512,
  ECDH: 130,
  "KYBER-768": 2272,
};

for (const method of METHODS) {
  describe(`End-to-end (Phase 1-3): ${method}`, () => {
    it("signed handshake, two-way GCM+AAD+seq messaging, and signed encrypted file transfer", async () => {
      const server = await createServer();
      const ali = await server.connect("ali", "Ali");
      const ayse = await server.connect("ayse", "Ayse");
      const clientCipher = new WebCryptoGcmCipher();

      const aliHs = await clientHandshake(ali, server.orchestrator, method);
      const ayseHs = await clientHandshake(ayse, server.orchestrator, method);
      assert.equal(aliHs.packetBytes, EXPECTED_BYTES[method]);
      assert.notEqual(
        Buffer.from(aliHs.key).toString("hex"),
        Buffer.from(ayseHs.key).toString("hex"),
      );

      // 1) Ali -> Ayşe (seq 0)
      const n1 = clientCipher.generateNonce();
      const sendRes = await ali.request("message.send", {
        messageId: "m-1",
        to: "ayse",
        mode: "SECURE",
        nonce: encodeBase64(n1),
        seq: 0,
        payload: encodeBase64(
          await clientCipher.encrypt(
            text("Merhaba Ayse, gizli mesaj"),
            aliHs.key,
            n1,
            buildMessageAad({
              messageId: "m-1",
              roomId: null,
              from: "ali",
              mode: "SECURE",
              seq: 0,
            }),
          ),
        ),
      });
      assert.deepEqual(sendRes.data, {
        messageId: "m-1",
        deliveredTo: ["ayse"],
      });
      const chat = ayse.pushesOfType("chat.message")[0] as Push;
      assert.equal(chat.data.from, "ali");
      assert.equal(chat.data.seq, 0);
      assert.equal(
        fromText(
          await clientCipher.decrypt(
            decodeBase64(chat.data.payload)!,
            ayseHs.key,
            decodeBase64(chat.data.nonce)!,
            buildMessageAad({
              messageId: "m-1",
              roomId: null,
              from: "ali",
              mode: "SECURE",
              seq: 0,
            }),
          ),
        ),
        "Merhaba Ayse, gizli mesaj",
      );

      // 2) Ayşe -> Ali (seq 0) + ACK
      const n2 = clientCipher.generateNonce();
      await ayse.request("message.send", {
        messageId: "m-2",
        to: "ali",
        mode: "SECURE",
        nonce: encodeBase64(n2),
        seq: 0,
        payload: encodeBase64(
          await clientCipher.encrypt(
            text("Aldim, tesekkurler"),
            ayseHs.key,
            n2,
            buildMessageAad({
              messageId: "m-2",
              roomId: null,
              from: "ayse",
              mode: "SECURE",
              seq: 0,
            }),
          ),
        ),
      });
      const reply = ali.pushesOfType("chat.message")[0] as Push;
      assert.equal(
        fromText(
          await clientCipher.decrypt(
            decodeBase64(reply.data.payload)!,
            aliHs.key,
            decodeBase64(reply.data.nonce)!,
            buildMessageAad({
              messageId: "m-2",
              roomId: null,
              from: "ayse",
              mode: "SECURE",
              seq: 0,
            }),
          ),
        ),
        "Aldim, tesekkurler",
      );
      const ack = await ayse.request("message.ack", {
        messageId: "m-1",
        to: "ali",
      });
      assert.equal(ack.ok, true);

      // 3) Ali -> Ayşe signed 2-chunk encrypted file (Ali sendSeq 1, 2; Ayşe recvSeq 1, 2)
      const file = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 5000).map(
        (_, i) => (i * 31 + 7) & 0xff,
      );
      const fileSha = sha256(file);
      const start = await ali.request("file.start", {
        transferId: "f-1",
        to: "ayse",
        fileName: "rapor.pdf",
        mimeType: "application/pdf",
        sizeBytes: file.length,
        totalChunks: 2,
        sha256: fileSha,
        mode: "SECURE",
      });
      assert.deepEqual(start.data, { accepted: true });
      for (const [index, offset] of [0, FILE_CHUNK_SIZE_BYTES].entries()) {
        const chunk = file.subarray(offset, offset + FILE_CHUNK_SIZE_BYTES);
        const chunkNonce = clientCipher.generateNonce();
        const seq = 1 + index;
        const res = await ali.request("file.chunk", {
          transferId: "f-1",
          chunkIndex: index,
          nonce: encodeBase64(chunkNonce),
          seq,
          payload: encodeBase64(
            await clientCipher.encrypt(
              chunk,
              aliHs.key,
              chunkNonce,
              buildFileChunkAad({
                transferId: "f-1",
                chunkIndex: index,
                roomId: null,
                seq,
              }),
            ),
          ),
        });
        assert.equal(res.ok, true, JSON.stringify(res.error));
      }
      const authorSig = await ali.identity.signFile({
        transferId: "f-1",
        roomId: null,
        from: "ali",
        fileName: "rapor.pdf",
        mimeType: "application/pdf",
        sizeBytes: file.length,
        totalChunks: 2,
        sha256: fileSha,
      });
      assert.deepEqual(
        (
          await ali.request("file.end", {
            transferId: "f-1",
            senderPublicKeyBase64: ali.identity.publicKeyBase64,
            authorSignatureBase64: authorSig,
          })
        ).data,
        { verified: true },
      );

      assert.deepEqual(
        (await ayse.request("file.download", { transferId: "f-1" })).data,
        { complete: true },
      );
      const parts = await Promise.all(
        ayse.pushesOfType("file.chunk").map((p) =>
          clientCipher.decrypt(
            decodeBase64(p.data.payload)!,
            ayseHs.key,
            decodeBase64(p.data.nonce)!,
            buildFileChunkAad({
              transferId: "f-1",
              chunkIndex: p.data.chunkIndex,
              roomId: null,
              seq: p.data.seq,
            }),
          ),
        ),
      );
      assert.equal(sha256(Buffer.concat(parts)), fileSha);
    });
  });
}

describe("End-to-end: mixed scenarios", () => {
  it("INSECURE mode supports messaging without a handshake", async () => {
    const server = await createServer();
    const ali = await server.connect("ali", "Ali");
    const ayse = await server.connect("ayse", "Ayse");
    const res = await ali.request("message.send", {
      messageId: "m-1",
      to: "ayse",
      mode: "INSECURE",
      nonce: null,
      payload: "Selam",
    });
    assert.equal(res.ok, true);
    assert.equal(
      (ayse.pushesOfType("chat.message")[0] as Push).data.payload,
      "Selam",
    );
  });

  it("a SECURE sender cannot leak plaintext to an INSECURE recipient", async () => {
    const server = await createServer();
    const ali = await server.connect("ali", "Ali");
    await server.connect("ayse", "Ayse");
    const hs = await clientHandshake(ali, server.orchestrator, "ECDH");
    const cipher = new WebCryptoGcmCipher();
    const nonce = cipher.generateNonce();
    const res = await ali.request("message.send", {
      messageId: "m-1",
      to: "ayse",
      mode: "SECURE",
      nonce: encodeBase64(nonce),
      seq: 0,
      payload: encodeBase64(
        await cipher.encrypt(
          text("gizli"),
          hs.key,
          nonce,
          buildMessageAad({
            messageId: "m-1",
            roomId: null,
            from: "ali",
            mode: "SECURE",
            seq: 0,
          }),
        ),
      ),
    });
    assert.equal(res.error?.code, "MODE_MISMATCH");
  });

  it("rekeying invalidates messages encrypted with the old key and returns DECRYPT_FAILED", async () => {
    const server = await createServer();
    const ali = await server.connect("ali", "Ali");
    const ayse = await server.connect("ayse", "Ayse");
    const cipher = new WebCryptoGcmCipher();
    const oldKey = (await clientHandshake(ali, server.orchestrator, "ECDH"))
      .key;
    await clientHandshake(ayse, server.orchestrator, "ECDH");
    const newKey = (
      await clientHandshake(ali, server.orchestrator, "KYBER-768")
    ).key;
    assert.notEqual(
      Buffer.from(oldKey).toString("hex"),
      Buffer.from(newKey).toString("hex"),
    );

    const nonce = cipher.generateNonce();
    const stale = await ali.request("message.send", {
      messageId: "m-1",
      to: "ayse",
      mode: "SECURE",
      nonce: encodeBase64(nonce),
      seq: 0,
      payload: encodeBase64(
        await cipher.encrypt(
          text("eski anahtar"),
          oldKey,
          nonce,
          buildMessageAad({
            messageId: "m-1",
            roomId: null,
            from: "ali",
            mode: "SECURE",
            seq: 0,
          }),
        ),
      ),
    });
    assert.equal(stale.error?.code, "DECRYPT_FAILED");
  });
});
