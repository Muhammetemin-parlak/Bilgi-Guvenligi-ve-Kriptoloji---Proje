import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { WebSocket } from "ws";
import { CipherEngine } from "@kripto/crypto";
import type { AesEngineMode } from "@kripto/crypto";
import { PROTOCOL_VERSION } from "@kripto/protocol";
import { MESSAGE_ROUTES, MessageController } from "../controllers/message-controller.ts";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import { RelayEngine, RelayError } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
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
  public traffic: Array<{ from: string; to: string; mode: string; plain: string; cipher?: string }> = [];
  override logRelayTraffic(from: string, to: string, mode: string, plain: string, cipher?: string): void {
    this.traffic.push({ from, to, mode, plain, cipher });
  }
}

// Sabit, birbirinden farklı AES-128 anahtarları (her istemci için ayrı).
const keyOf = (seed: number) => new Uint8Array(16).map((_, i) => (seed * 17 + i * 3) & 0xff);
const KEYS: Record<string, Uint8Array> = { a: keyOf(1), b: keyOf(2), c: keyOf(3) };
const text = (s: string) => new TextEncoder().encode(s);
const str = (b: Uint8Array) => new TextDecoder().decode(b);

function setup(engineMode: AesEngineMode = "MANUAL") {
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
  const controller = new MessageController({ relayEngine: relay });
  const router = new MessageRouter(sessionStore, logger);
  controller.register(router);

  const makeSecure = (id: string) => sessionStore.setSecurityContext(id, "SECURE", "ECDH", KEYS[id] as Uint8Array);
  const session = (id: string) => sessionStore.get(id)!;
  const pushesTo = (id: string) => pushes.filter((p) => p.socket === sockets[id]);
  const send = async (from: string, id: string, type: string, data: unknown) => {
    const raw = Buffer.from(
      JSON.stringify({ v: PROTOCOL_VERSION, kind: "req", id, type, ts: Date.now(), data }),
      "utf8"
    );
    await router.dispatch(sockets[from] as WebSocket, from, raw, sender);
    return responses[responses.length - 1] as Res;
  };
  /** İstemci tarafı: kendi anahtarıyla şifreler. */
  const clientEncrypt = async (from: string, message: string, iv: Uint8Array) => ({
    iv: encodeBase64(iv),
    payload: encodeBase64(await cipher.encrypt(text(message), KEYS[from] as Uint8Array, iv)),
  });

  return { pushes, responses, sockets, sessionStore, logger, cipher, relay, session, makeSecure, pushesTo, send, clientEncrypt };
}

describe("RelayEngine — INSECURE mode", () => {
  it("forwards plaintext unchanged to the recipient, keeps iv null, and does not send it back to the sender", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1", to: "b", mode: "INSECURE", iv: null, payload: "Merhaba",
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { messageId: "m1", deliveredTo: ["b"] });

    const push = env.pushesTo("b")[0] as Push;
    assert.equal(push.type, "chat.message");
    assert.deepEqual(push.data, {
      messageId: "m1", from: "a", fromName: "Kisi-a", mode: "INSECURE", iv: null, payload: "Merhaba",
    });
    assert.equal(env.pushesTo("a").length, 0);
    assert.equal(env.pushesTo("c").length, 0);
  });

  it("broadcasts to everyone except the sender when `to` is empty", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1", mode: "INSECURE", iv: null, payload: "Herkese",
    });
    assert.deepEqual(res.data.deliveredTo.sort(), ["b", "c"]);
    assert.equal(env.pushesTo("b").length, 1);
    assert.equal(env.pushesTo("c").length, 1);
  });

  it("returns INVALID_PAYLOAD when an IV is sent in INSECURE mode", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1", to: "b", mode: "INSECURE", iv: encodeBase64(new Uint8Array(16)), payload: "x",
    });
    assert.equal(res.error?.code, "INVALID_PAYLOAD");
  });
});

for (const engineMode of ["MANUAL", "LIBRARY"] as AesEngineMode[]) {
  describe(`RelayEngine — SECURE mode (${engineMode} AES)`, () => {
    it("decrypts with the sender's key and re-encrypts with the recipient's key and a new IV", async () => {
      const env = setup(engineMode);
      env.makeSecure("a");
      env.makeSecure("b");
      const clientIv = new Uint8Array(16).fill(7);
      const { iv, payload } = await env.clientEncrypt("a", "Gizli selam", clientIv);

      const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
        messageId: "m1", to: "b", mode: "SECURE", iv, payload,
      });
      assert.equal(res.ok, true);
      assert.deepEqual(res.data, { messageId: "m1", deliveredTo: ["b"] });

      const push = env.pushesTo("b")[0] as Push;
      const outIv = decodeBase64(push.data.iv) as Uint8Array;
      const outCipher = decodeBase64(push.data.payload) as Uint8Array;

      // Alıcı kendi anahtarıyla düz metni okuyabilmeli.
      assert.equal(str(await env.cipher.decrypt(outCipher, KEYS.b as Uint8Array, outIv)), "Gizli selam");
      // IV yenilenmiş ve şifreli metin gönderenin gönderdiğinden farklı olmalı.
      assert.notEqual(push.data.iv, iv);
      assert.notEqual(push.data.payload, payload);
      // Gönderenin anahtarı alıcıda ÇALIŞMAMALI (anahtarlar birbirine sızmaz).
      await assert.rejects(() => env.cipher.decrypt(outCipher, KEYS.a as Uint8Array, outIv));
      // Sunucu düz metni ve şifreli önizlemeyi loglamış olmalı.
      assert.equal(env.logger.traffic[0]?.plain, "Gizli selam");
      assert.equal(env.logger.traffic[0]?.cipher?.length, 32);
    });

    it("each broadcast recipient receives the message encrypted with their own key and a unique IV", async () => {
      const env = setup(engineMode);
      for (const id of ["a", "b", "c"]) env.makeSecure(id);
      const { iv, payload } = await env.clientEncrypt("a", "Herkese gizli", new Uint8Array(16).fill(1));
      const res = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "m2", mode: "SECURE", iv, payload });
      assert.deepEqual(res.data.deliveredTo.sort(), ["b", "c"]);

      const pb = env.pushesTo("b")[0] as Push;
      const pc = env.pushesTo("c")[0] as Push;
      assert.notEqual(pb.data.iv, pc.data.iv);
      assert.notEqual(pb.data.payload, pc.data.payload);
      assert.equal(
        str(await env.cipher.decrypt(decodeBase64(pb.data.payload)!, KEYS.b as Uint8Array, decodeBase64(pb.data.iv)!)),
        "Herkese gizli"
      );
      assert.equal(
        str(await env.cipher.decrypt(decodeBase64(pc.data.payload)!, KEYS.c as Uint8Array, decodeBase64(pc.data.iv)!)),
        "Herkese gizli"
      );
    });
  });
}

describe("RelayEngine — error cases", () => {
  it("returns MODE_MISMATCH when the message mode does not match the session mode", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1", to: "b", mode: "SECURE", iv: encodeBase64(new Uint8Array(16)), payload: "AAAA",
    });
    assert.equal(res.error?.code, "MODE_MISMATCH");
    assert.equal(env.pushes.length, 0);
  });

  it("returns HANDSHAKE_REQUIRED for SECURE sessions without an established key", async () => {
    const env = setup();
    env.sessionStore.setSecurityContext("a", "SECURE", null, null);
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1", to: "b", mode: "SECURE", iv: encodeBase64(new Uint8Array(16)), payload: "AAAA",
    });
    assert.equal(res.error?.code, "HANDSHAKE_REQUIRED");
  });

  it("returns TARGET_NOT_FOUND for missing recipients and attempts to send to oneself", async () => {
    const env = setup();
    const r1 = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "m", to: "yok", mode: "INSECURE", iv: null, payload: "x" });
    assert.equal(r1.error?.code, "TARGET_NOT_FOUND");
    const r2 = await env.send("a", "r2", MESSAGE_ROUTES.send, { messageId: "m", to: "a", mode: "INSECURE", iv: null, payload: "x" });
    assert.equal(r2.error?.code, "TARGET_NOT_FOUND");
  });

  it("does not deliver to a recipient in a different mode (SECURE does not leak plaintext): MODE_MISMATCH", async () => {
    const env = setup();
    env.makeSecure("a"); // b INSECURE kalır
    const { iv, payload } = await env.clientEncrypt("a", "gizli", new Uint8Array(16).fill(2));
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "m", to: "b", mode: "SECURE", iv, payload });
    assert.equal(res.error?.code, "MODE_MISMATCH");
    assert.equal(env.pushes.length, 0);
  });

  it("broadcasts only to ready clients in the same mode", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b"); // c INSECURE
    const { iv, payload } = await env.clientEncrypt("a", "gizli", new Uint8Array(16).fill(2));
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "m", mode: "SECURE", iv, payload });
    assert.deepEqual(res.data.deliveredTo, ["b"]);
    assert.equal(env.pushesTo("c").length, 0);
  });

  it("returns DECRYPT_FAILED for ciphertext whose length is not a multiple of 16", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m", to: "b", mode: "SECURE",
      iv: encodeBase64(new Uint8Array(16)), payload: encodeBase64(new Uint8Array(17)),
    });
    assert.equal(res.error?.code, "DECRYPT_FAILED");
    assert.equal(env.pushes.length, 0);
  });

  it("returns INVALID_PAYLOAD for invalid Base64 or an IV that is not 16 bytes", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const r1 = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "m", to: "b", mode: "SECURE", iv: "###", payload: "AAAA" });
    assert.equal(r1.error?.code, "INVALID_PAYLOAD");
    const r2 = await env.send("a", "r2", MESSAGE_ROUTES.send, {
      messageId: "m", to: "b", mode: "SECURE", iv: encodeBase64(new Uint8Array(8)), payload: "AAAA",
    });
    assert.equal(r2.error?.code, "INVALID_PAYLOAD");
  });

  it("does not treat clients with closed sockets as recipients", async () => {
    const env = setup();
    (env.sockets.b as unknown as { readyState: number }).readyState = 3;
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "m", to: "b", mode: "INSECURE", iv: null, payload: "x" });
    assert.equal(res.error?.code, "TARGET_NOT_FOUND");
  });

  it("RelayError preserves the protocol error code", () => {
    const error = new RelayError("DECRYPT_FAILED", "x");
    assert.equal(error.code, "DECRYPT_FAILED");
    assert.ok(error instanceof Error);
  });
});

describe("MessageController — message.ack", () => {
  it("forwards ACK to the original sender as a `message.ack` push", async () => {
    const env = setup();
    const res = await env.send("b", "r1", MESSAGE_ROUTES.ack, { messageId: "m1", to: "a" });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { messageId: "m1" });
    const push = env.pushesTo("a")[0] as Push;
    assert.equal(push.type, "message.ack");
    assert.deepEqual(push.data, { messageId: "m1", from: "b" });
  });

  it("returns INVALID_PAYLOAD when `to` is missing and TARGET_NOT_FOUND when the recipient is absent", async () => {
    const env = setup();
    const r1 = await env.send("b", "r1", MESSAGE_ROUTES.ack, { messageId: "m1" });
    assert.equal(r1.error?.code, "INVALID_PAYLOAD");
    const r2 = await env.send("b", "r2", MESSAGE_ROUTES.ack, { messageId: "m1", to: "yok" });
    assert.equal(r2.error?.code, "TARGET_NOT_FOUND");
  });

  it("the router rejects invalid schemas with INVALID_PAYLOAD", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, { messageId: "", mode: "INSECURE", iv: null, payload: "x" });
    assert.equal(res.error?.code, "INVALID_PAYLOAD");
  });
});
