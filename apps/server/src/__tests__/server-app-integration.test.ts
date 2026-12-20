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
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { WebCryptoGcmCipher } from "../core/gcm-cipher.ts";
import { ServerApp } from "../server-app.ts";
import {
  createTestDeviceIdentity,
  createTestServerIdentity,
  deriveTestSessionKey,
  makeHandshakeNonce,
} from "./test-helpers.ts";

interface Frame {
  kind: "res" | "push";
  re?: string;
  ok?: boolean;
  type?: string;
  data?: any;
  error?: { code: string; message: string };
}

class WsTestClient {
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

  private async waitFor<T>(
    find: () => T | undefined,
    label: string,
  ): Promise<T> {
    const deadline = Date.now() + 5000;
    for (;;) {
      const found = find();
      if (found !== undefined) return found;
      if (Date.now() > deadline) throw new Error(`Zaman aşımı: ${label}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 40);
      });
    }
  }

  public async request(type: string, data: unknown): Promise<Frame> {
    const id = `req-${++this.counter}`;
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
      `${type} res`,
    );
  }

  public async waitPush(
    predicate: (frame: Frame) => boolean,
    label: string,
  ): Promise<Frame> {
    return this.waitFor(
      () => this.frames.find((f) => f.kind === "push" && predicate(f)),
      label,
    );
  }
}

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const orchestrator = new KeyExchangeOrchestrator();

async function runHandshake(
  client: WsTestClient,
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
    assert.equal(res.ok, true);
    serverKey = decodeBase64(res.data.serverPublicKey);
  }
  const begin = await strategy.clientBegin(serverKey);
  const complete = await client.request("handshake.complete", {
    method,
    clientPayload: encodeBase64(begin.clientPayload),
    clientNonce,
  });
  assert.equal(complete.ok, true);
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

describe("ServerApp full controller integration", () => {
  let storageDir: string;
  let app: ServerApp;
  let port: number;

  before(async () => {
    storageDir = await mkdtemp(path.join(tmpdir(), "kripto-server-app-"));
    const ca = await createTestServerIdentity();
    app = new ServerApp({
      host: "127.0.0.1",
      port: 0,
      storageDir,
      serverIdentity: ca.serverIdentity,
    });
    await app.start();
    port = app.getBoundPort();
  });

  after(async () => {
    await app.stop();
    await rm(storageDir, { recursive: true, force: true });
  });

  it("defaults to port 3001", () => {
    const defaultApp = new ServerApp({ storageDir });
    assert.equal(defaultApp.port, 3001);
  });

  it("handles signed handshake, profile key, rooms, GCM+AAD+seq messages, signed files, and disconnects over real WebSocket", async () => {
    const ali = new WsTestClient(
      `ws://127.0.0.1:${port}/?clientId=ali-app&name=Ali`,
    );
    const ayse = new WsTestClient(
      `ws://127.0.0.1:${port}/?clientId=ayse-app&name=Ayse`,
    );
    await Promise.all([ali.opened(), ayse.opened()]);

    try {
      const cipher = new WebCryptoGcmCipher();
      const aliId = await createTestDeviceIdentity();
      assert.equal(
        (
          await ali.request("session.profile", {
            publicKeyBase64: aliId.publicKeyBase64,
          })
        ).ok,
        true,
      );

      const aliKey = await runHandshake(ali, "ali-app", "ECDH");
      const ayseKey = await runHandshake(ayse, "ayse-app", "KYBER-768");

      const createRes = await ali.request("room.create", {
        id: "entegrasyon-odasi",
        name: "Entegrasyon Odası",
        visibility: "public",
        mode: "SECURE",
      });
      assert.equal(createRes.ok, true);

      const joinRes = await ayse.request("room.join", {
        roomId: "entegrasyon-odasi",
      });
      assert.equal(joinRes.ok, true);

      // Encrypted message (seq 0)
      const msgNonce = cipher.generateNonce();
      const msgRes = await ali.request("message.send", {
        messageId: "m-app-1",
        roomId: "entegrasyon-odasi",
        mode: "SECURE",
        aesEngine: "MANUAL",
        nonce: encodeBase64(msgNonce),
        seq: 0,
        payload: encodeBase64(
          await cipher.encrypt(
            new TextEncoder().encode("Selam ServerApp"),
            aliKey,
            msgNonce,
            buildMessageAad({
              messageId: "m-app-1",
              roomId: "entegrasyon-odasi",
              from: "ali-app",
              mode: "SECURE",
              seq: 0,
            }),
          ),
        ),
      });
      assert.deepEqual(msgRes.data, {
        messageId: "m-app-1",
        deliveredTo: ["ayse-app"],
      });

      const msgPush = await ayse.waitPush(
        (f) => f.type === "chat.message" && f.data?.messageId === "m-app-1",
        "chat.message push",
      );
      const plain = new TextDecoder().decode(
        await cipher.decrypt(
          decodeBase64(msgPush.data.payload)!,
          ayseKey,
          decodeBase64(msgPush.data.nonce)!,
          buildMessageAad({
            messageId: "m-app-1",
            roomId: "entegrasyon-odasi",
            from: "ali-app",
            mode: "SECURE",
            seq: msgPush.data.seq,
          }),
        ),
      );
      assert.equal(plain, "Selam ServerApp");

      // Signed encrypted 2-chunk file (Ali seq 1, 2)
      const fileBytes = new Uint8Array(FILE_CHUNK_SIZE_BYTES + 1234).map(
        (_, i) => (i * 23 + 3) & 0xff,
      );
      const expectedSha = sha256(fileBytes);
      assert.equal(
        (
          await ali.request("file.start", {
            transferId: "t-app-1",
            roomId: "entegrasyon-odasi",
            fileName: "rapor.pdf",
            mimeType: "application/pdf",
            sizeBytes: fileBytes.length,
            totalChunks: 2,
            sha256: expectedSha,
            mode: "SECURE",
          })
        ).ok,
        true,
      );

      for (const [idx, offset] of [0, FILE_CHUNK_SIZE_BYTES].entries()) {
        const nonce = cipher.generateNonce();
        const slice = fileBytes.subarray(offset, offset + FILE_CHUNK_SIZE_BYTES);
        const seq = 1 + idx;
        assert.equal(
          (
            await ali.request("file.chunk", {
              transferId: "t-app-1",
              roomId: "entegrasyon-odasi",
              chunkIndex: idx,
              nonce: encodeBase64(nonce),
              seq,
              payload: encodeBase64(
                await cipher.encrypt(
                  slice,
                  aliKey,
                  nonce,
                  buildFileChunkAad({
                    transferId: "t-app-1",
                    chunkIndex: idx,
                    roomId: "entegrasyon-odasi",
                    seq,
                  }),
                ),
              ),
            })
          ).ok,
          true,
        );
      }

      const authorSig = await aliId.signFile({
        transferId: "t-app-1",
        roomId: "entegrasyon-odasi",
        from: "ali-app",
        fileName: "rapor.pdf",
        mimeType: "application/pdf",
        sizeBytes: fileBytes.length,
        totalChunks: 2,
        sha256: expectedSha,
      });
      assert.equal(
        (
          await ali.request("file.end", {
            transferId: "t-app-1",
            roomId: "entegrasyon-odasi",
            senderPublicKeyBase64: aliId.publicKeyBase64,
            authorSignatureBase64: authorSig,
          })
        ).ok,
        true,
      );
      await ayse.waitPush(
        (f) => f.type === "file.available" && f.data?.transferId === "t-app-1",
        "file.available",
      );

      assert.equal(
        (
          await ayse.request("file.download", {
            transferId: "t-app-1",
            roomId: "entegrasyon-odasi",
          })
        ).ok,
        true,
      );
      await ayse.waitPush(
        (f) => f.type === "file.end" && f.data?.transferId === "t-app-1",
        "file.end",
      );

      const downloadedChunks = await Promise.all(
        ayse.frames
          .filter(
            (f) =>
              f.kind === "push" &&
              f.type === "file.chunk" &&
              f.data?.transferId === "t-app-1",
          )
          .map((f) =>
            cipher.decrypt(
              decodeBase64(f.data.payload)!,
              ayseKey,
              decodeBase64(f.data.nonce)!,
              buildFileChunkAad({
                transferId: "t-app-1",
                chunkIndex: f.data.chunkIndex,
                roomId: "entegrasyon-odasi",
                seq: f.data.seq,
              }),
            ),
          ),
      );
      assert.equal(sha256(Buffer.concat(downloadedChunks)), expectedSha);

      ayse.close();
      await ali.waitPush(
        (f) =>
          f.type === "room.members" &&
          f.data?.roomId === "entegrasyon-odasi" &&
          Array.isArray(f.data?.members) &&
          f.data.members.length === 1 &&
          f.data.members[0]?.clientId === "ali-app",
        "room.members after disconnect",
      );
    } finally {
      ali.close();
      ayse.close();
    }
  });
});
