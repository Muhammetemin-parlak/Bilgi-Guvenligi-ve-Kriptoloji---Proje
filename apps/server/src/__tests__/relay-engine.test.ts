import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeBase64, encodeBase64 } from "@kripto/crypto";
import { buildMessageAad, PROTOCOL_VERSION } from "@kripto/protocol";
import type { WebSocket } from "ws";
import {
  MESSAGE_ROUTES,
  MessageController,
} from "../controllers/message-controller.ts";
import { RelayError } from "../core/errors.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";
import { createTestCipher } from "./test-helpers.ts";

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
  public traffic: Array<{
    from: string;
    to: string;
    mode: string;
    plain: string;
    cipher?: string;
  }> = [];
  override logRelayTraffic(
    from: string,
    to: string,
    mode: string,
    plain: string,
    cipher?: string,
  ): void {
    this.traffic.push({ from, to, mode, plain, cipher });
  }
}

const keyOf = (seed: number) =>
  new Uint8Array(16).map((_, i) => (seed * 17 + i * 3) & 0xff);
const KEYS: Record<string, Uint8Array> = {
  a: keyOf(1),
  b: keyOf(2),
  c: keyOf(3),
};
const text = (s: string) => new TextEncoder().encode(s);
const str = (b: Uint8Array) => new TextDecoder().decode(b);

function setup() {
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
  for (const id of ["a", "b", "c"]) {
    sockets[id] = { readyState: 1 } as unknown as WebSocket;
    sessionStore.upsert(id, `Kisi-${id}`, sockets[id] as WebSocket);
  }
  const relay = new RelayEngine({
    sessionStore,
    cipherEngine: cipher,
    sender,
    logger,
  });
  const controller = new MessageController({ relayEngine: relay });
  const router = new MessageRouter(sessionStore, logger);
  controller.register(router);

  const makeSecure = (id: string) =>
    sessionStore.setSecurityContext(id, "SECURE", "ECDH", KEYS[id] as Uint8Array);
  const session = (id: string) => sessionStore.get(id)!;
  const pushesTo = (id: string) =>
    pushes.filter((p) => p.socket === sockets[id]);
  const send = async (from: string, id: string, type: string, data: unknown) => {
    const raw = Buffer.from(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        kind: "req",
        id,
        type,
        ts: Date.now(),
        data,
      }),
      "utf8",
    );
    await router.dispatch(sockets[from] as WebSocket, from, raw, sender);
    return responses[responses.length - 1] as Res;
  };
  const clientEncrypt = async (
    from: string,
    messageId: string,
    message: string,
    seq: number,
    roomId: string | null = null,
    nonce: Uint8Array = cipher.generateNonce(),
  ) => {
    const aad = buildMessageAad({
      messageId,
      roomId,
      from,
      mode: "SECURE",
      seq,
    });
    return {
      nonce: encodeBase64(nonce),
      seq,
      payload: encodeBase64(
        await cipher.encrypt(text(message), KEYS[from] as Uint8Array, nonce, aad),
      ),
    };
  };

  return {
    pushes,
    responses,
    sockets,
    sessionStore,
    logger,
    cipher,
    relay,
    session,
    makeSecure,
    pushesTo,
    send,
    clientEncrypt,
  };
}

describe("RelayEngine — INSECURE mode", () => {
  it("forwards plaintext unchanged, keeps nonce and seq null, and does not echo to sender", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "INSECURE",
      nonce: null,
      seq: null,
      payload: "Merhaba",
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { messageId: "m1", deliveredTo: ["b"] });

    const push = env.pushesTo("b")[0] as Push;
    assert.equal(push.type, "chat.message");
    assert.deepEqual(push.data, {
      messageId: "m1",
      from: "a",
      fromName: "Kisi-a",
      mode: "INSECURE",
      nonce: null,
      seq: null,
      payload: "Merhaba",
    });
    assert.equal(env.pushesTo("a").length, 0);
    assert.equal(env.pushesTo("c").length, 0);
  });

  it("broadcasts to everyone except the sender when `to` is empty", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      mode: "INSECURE",
      nonce: null,
      payload: "Herkese",
    });
    assert.deepEqual(res.data.deliveredTo.sort(), ["b", "c"]);
  });

  it("returns INVALID_PAYLOAD when a nonce or seq is sent in INSECURE mode", async () => {
    const env = setup();
    const r1 = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "INSECURE",
      nonce: encodeBase64(new Uint8Array(12)),
      payload: "x",
    });
    assert.equal(r1.error?.code, "INVALID_PAYLOAD");

    const r2 = await env.send("a", "r2", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "INSECURE",
      nonce: null,
      seq: 0,
      payload: "x",
    });
    assert.equal(r2.error?.code, "INVALID_PAYLOAD");
  });
});

describe("RelayEngine — SECURE mode (AES-128-GCM + AAD + seq)", () => {
  it("decrypts with sender key + AAD and re-encrypts per recipient with fresh 12B nonce and monotonic seq", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const clientNonce = new Uint8Array(12).fill(7);
    const enc = await env.clientEncrypt(
      "a",
      "m1",
      "Gizli selam",
      0,
      null,
      clientNonce,
    );

    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "SECURE",
      nonce: enc.nonce,
      seq: enc.seq,
      payload: enc.payload,
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { messageId: "m1", deliveredTo: ["b"] });
    assert.equal(env.session("a").recvSeq, 1);
    assert.equal(env.session("b").sendSeq, 1);

    const push = env.pushesTo("b")[0] as Push;
    assert.equal(push.data.seq, 0);
    const outNonce = decodeBase64(push.data.nonce) as Uint8Array;
    assert.equal(outNonce.byteLength, 12);
    const outCipher = decodeBase64(push.data.payload) as Uint8Array;
    const recipientAad = buildMessageAad({
      messageId: "m1",
      roomId: null,
      from: "a",
      mode: "SECURE",
      seq: 0,
    });

    assert.equal(
      str(
        await env.cipher.decrypt(
          outCipher,
          KEYS.b as Uint8Array,
          outNonce,
          recipientAad,
        ),
      ),
      "Gizli selam",
    );
    assert.notEqual(push.data.nonce, enc.nonce);
    assert.notEqual(push.data.payload, enc.payload);
    await assert.rejects(() =>
      env.cipher.decrypt(
        outCipher,
        KEYS.a as Uint8Array,
        outNonce,
        recipientAad,
      ),
    );
    assert.equal(env.logger.traffic[0]?.plain, "Gizli selam");
    assert.equal(env.logger.traffic[0]?.cipher?.length, 32);
  });

  it("each broadcast recipient gets a unique nonce, independent seq, and its own key", async () => {
    const env = setup();
    for (const id of ["a", "b", "c"]) env.makeSecure(id);
    const enc = await env.clientEncrypt("a", "m2", "Herkese gizli", 0);
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m2",
      mode: "SECURE",
      nonce: enc.nonce,
      seq: enc.seq,
      payload: enc.payload,
    });
    assert.deepEqual(res.data.deliveredTo.sort(), ["b", "c"]);

    const pb = env.pushesTo("b")[0] as Push;
    const pc = env.pushesTo("c")[0] as Push;
    assert.notEqual(pb.data.nonce, pc.data.nonce);
    assert.notEqual(pb.data.payload, pc.data.payload);

    const aad = buildMessageAad({
      messageId: "m2",
      roomId: null,
      from: "a",
      mode: "SECURE",
      seq: 0,
    });
    assert.equal(
      str(
        await env.cipher.decrypt(
          decodeBase64(pb.data.payload)!,
          KEYS.b as Uint8Array,
          decodeBase64(pb.data.nonce)!,
          aad,
        ),
      ),
      "Herkese gizli",
    );
    assert.equal(
      str(
        await env.cipher.decrypt(
          decodeBase64(pc.data.payload)!,
          KEYS.c as Uint8Array,
          decodeBase64(pc.data.nonce)!,
          aad,
        ),
      ),
      "Herkese gizli",
    );
  });

  it("rejects replayed, skipped, and out-of-order seq values with DECRYPT_FAILED without advancing recvSeq", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");

    const enc0 = await env.clientEncrypt("a", "m0", "ilk", 0);
    assert.equal(
      (
        await env.send("a", "r0", MESSAGE_ROUTES.send, {
          messageId: "m0",
          to: "b",
          mode: "SECURE",
          nonce: enc0.nonce,
          seq: enc0.seq,
          payload: enc0.payload,
        })
      ).ok,
      true,
    );
    assert.equal(env.session("a").recvSeq, 1);

    // Replay seq 0
    const replay = await env.send("a", "r-replay", MESSAGE_ROUTES.send, {
      messageId: "m0",
      to: "b",
      mode: "SECURE",
      nonce: enc0.nonce,
      seq: enc0.seq,
      payload: enc0.payload,
    });
    assert.equal(replay.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 1);

    // Skipped seq 2 (expected 1)
    const enc2 = await env.clientEncrypt("a", "m2", "atlandi", 2);
    const skipped = await env.send("a", "r-skip", MESSAGE_ROUTES.send, {
      messageId: "m2",
      to: "b",
      mode: "SECURE",
      nonce: enc2.nonce,
      seq: enc2.seq,
      payload: enc2.payload,
    });
    assert.equal(skipped.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 1);

    // Valid seq 1 still succeeds afterwards
    const enc1 = await env.clientEncrypt("a", "m1", "dogru sira", 1);
    const ok1 = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "SECURE",
      nonce: enc1.nonce,
      seq: enc1.seq,
      payload: enc1.payload,
    });
    assert.equal(ok1.ok, true);
    assert.equal(env.session("a").recvSeq, 2);
  });

  it("rejects tampered messageId (AAD mismatch) and tampered tag with DECRYPT_FAILED", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");

    const enc = await env.clientEncrypt("a", "m-orig", "gizli", 0);
    const wrongId = await env.send("a", "r-aad", MESSAGE_ROUTES.send, {
      messageId: "m-tampered",
      to: "b",
      mode: "SECURE",
      nonce: enc.nonce,
      seq: enc.seq,
      payload: enc.payload,
    });
    assert.equal(wrongId.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 0);

    const bytes = decodeBase64(enc.payload)!;
    bytes[bytes.length - 1] ^= 0x01;
    const wrongTag = await env.send("a", "r-tag", MESSAGE_ROUTES.send, {
      messageId: "m-orig",
      to: "b",
      mode: "SECURE",
      nonce: enc.nonce,
      seq: enc.seq,
      payload: encodeBase64(bytes),
    });
    assert.equal(wrongTag.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 0);
  });

  it("rejects reused AES-GCM nonce under the same session key even when seq increments", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");

    const reusedNonce = new Uint8Array(12).fill(0x42);
    const reusedNonceB64 = encodeBase64(reusedNonce);
    const aad0 = buildMessageAad({
      messageId: "m-nonce-0",
      roomId: null,
      from: "a",
      mode: "SECURE",
      seq: 0,
    });
    const ct0 = await env.cipher.encrypt(
      new TextEncoder().encode("first"),
      KEYS.a!,
      reusedNonce,
      aad0,
    );
    const ok0 = await env.send("a", "r-n0", MESSAGE_ROUTES.send, {
      messageId: "m-nonce-0",
      to: "b",
      mode: "SECURE",
      nonce: reusedNonceB64,
      seq: 0,
      payload: encodeBase64(ct0),
    });
    assert.equal(ok0.ok, true);
    assert.equal(env.session("a").recvSeq, 1);

    // Same nonce reused with incremented seq 1 must be rejected without advancing recvSeq
    const aad1 = buildMessageAad({
      messageId: "m-nonce-1",
      roomId: null,
      from: "a",
      mode: "SECURE",
      seq: 1,
    });
    const ct1 = await env.cipher.encrypt(
      new TextEncoder().encode("second-reused"),
      KEYS.a!,
      reusedNonce,
      aad1,
    );
    const dupNonce = await env.send("a", "r-n1", MESSAGE_ROUTES.send, {
      messageId: "m-nonce-1",
      to: "b",
      mode: "SECURE",
      nonce: reusedNonceB64,
      seq: 1,
      payload: encodeBase64(ct1),
    });
    assert.equal(dupNonce.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 1);
  });

  it("rejects cross-room and cross-sender ciphertext splicing via AAD binding", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");

    // Encrypt valid ciphertext for room-A, then splice it into direct (roomId: null)
    const nonceA = env.cipher.generateNonce();
    const roomAAad = buildMessageAad({
      messageId: "m-splice",
      roomId: "room-A",
      from: "a",
      mode: "SECURE",
      seq: 0,
    });
    const ctRoomA = await env.cipher.encrypt(
      new TextEncoder().encode("for room A only"),
      KEYS.a!,
      nonceA,
      roomAAad,
    );
    const crossRoom = await env.send("a", "r-xroom", MESSAGE_ROUTES.send, {
      messageId: "m-splice",
      to: "b",
      mode: "SECURE",
      nonce: encodeBase64(nonceA),
      seq: 0,
      payload: encodeBase64(ctRoomA),
    });
    assert.equal(crossRoom.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 0);

    // Encrypt valid ciphertext bound to sender "b", then attempt to send it as sender "a"
    const nonceB = env.cipher.generateNonce();
    const wrongSenderAad = buildMessageAad({
      messageId: "m-sender",
      roomId: null,
      from: "b",
      mode: "SECURE",
      seq: 0,
    });
    const ctWrongSender = await env.cipher.encrypt(
      new TextEncoder().encode("spoofed sender"),
      KEYS.a!,
      nonceB,
      wrongSenderAad,
    );
    const crossSender = await env.send("a", "r-xsender", MESSAGE_ROUTES.send, {
      messageId: "m-sender",
      to: "b",
      mode: "SECURE",
      nonce: encodeBase64(nonceB),
      seq: 0,
      payload: encodeBase64(ctWrongSender),
    });
    assert.equal(crossSender.error?.code, "DECRYPT_FAILED");
    assert.equal(env.session("a").recvSeq, 0);
  });
});

describe("RelayEngine — error cases", () => {
  it("returns MODE_MISMATCH when message mode differs from session mode", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "SECURE",
      nonce: encodeBase64(new Uint8Array(12)),
      seq: 0,
      payload: encodeBase64(new Uint8Array(16)),
    });
    assert.equal(res.error?.code, "MODE_MISMATCH");
    assert.equal(env.pushes.length, 0);
  });

  it("returns HANDSHAKE_REQUIRED for SECURE sessions without an established key", async () => {
    const env = setup();
    env.sessionStore.setSecurityContext("a", "SECURE", null, null);
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m1",
      to: "b",
      mode: "SECURE",
      nonce: encodeBase64(new Uint8Array(12)),
      seq: 0,
      payload: encodeBase64(new Uint8Array(16)),
    });
    assert.equal(res.error?.code, "HANDSHAKE_REQUIRED");
  });

  it("returns TARGET_NOT_FOUND for missing recipients and self-sends", async () => {
    const env = setup();
    const r1 = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "yok",
      mode: "INSECURE",
      nonce: null,
      payload: "x",
    });
    assert.equal(r1.error?.code, "TARGET_NOT_FOUND");
    const r2 = await env.send("a", "r2", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "a",
      mode: "INSECURE",
      nonce: null,
      payload: "x",
    });
    assert.equal(r2.error?.code, "TARGET_NOT_FOUND");
  });

  it("does not leak SECURE plaintext to INSECURE recipient (MODE_MISMATCH)", async () => {
    const env = setup();
    env.makeSecure("a");
    const enc = await env.clientEncrypt("a", "m", "gizli", 0);
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "b",
      mode: "SECURE",
      nonce: enc.nonce,
      seq: enc.seq,
      payload: enc.payload,
    });
    assert.equal(res.error?.code, "MODE_MISMATCH");
    assert.equal(env.pushes.length, 0);
  });

  it("broadcasts only to ready clients in the same mode", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const enc = await env.clientEncrypt("a", "m", "gizli", 0);
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m",
      mode: "SECURE",
      nonce: enc.nonce,
      seq: enc.seq,
      payload: enc.payload,
    });
    assert.deepEqual(res.data.deliveredTo, ["b"]);
    assert.equal(env.pushesTo("c").length, 0);
  });

  it("returns INVALID_PAYLOAD for invalid Base64, wrong nonce length, or payload shorter than 16-byte tag", async () => {
    const env = setup();
    env.makeSecure("a");
    env.makeSecure("b");
    const r1 = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "b",
      mode: "SECURE",
      nonce: "###",
      seq: 0,
      payload: encodeBase64(new Uint8Array(16)),
    });
    assert.equal(r1.error?.code, "INVALID_PAYLOAD");
    const r2 = await env.send("a", "r2", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "b",
      mode: "SECURE",
      nonce: encodeBase64(new Uint8Array(16)),
      seq: 0,
      payload: encodeBase64(new Uint8Array(16)),
    });
    assert.equal(r2.error?.code, "INVALID_PAYLOAD");
    const r3 = await env.send("a", "r3", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "b",
      mode: "SECURE",
      nonce: encodeBase64(new Uint8Array(12)),
      seq: 0,
      payload: encodeBase64(new Uint8Array(8)),
    });
    assert.equal(r3.error?.code, "INVALID_PAYLOAD");
  });

  it("does not treat clients with closed sockets as recipients", async () => {
    const env = setup();
    (env.sockets.b as unknown as { readyState: number }).readyState = 3;
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "m",
      to: "b",
      mode: "INSECURE",
      nonce: null,
      payload: "x",
    });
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
    const res = await env.send("b", "r1", MESSAGE_ROUTES.ack, {
      messageId: "m1",
      to: "a",
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { messageId: "m1" });
    const push = env.pushesTo("a")[0] as Push;
    assert.equal(push.type, "message.ack");
    assert.deepEqual(push.data, { messageId: "m1", from: "b" });
  });

  it("returns INVALID_PAYLOAD when `to` is missing and TARGET_NOT_FOUND when recipient is absent", async () => {
    const env = setup();
    const r1 = await env.send("b", "r1", MESSAGE_ROUTES.ack, {
      messageId: "m1",
    });
    assert.equal(r1.error?.code, "INVALID_PAYLOAD");
    const r2 = await env.send("b", "r2", MESSAGE_ROUTES.ack, {
      messageId: "m1",
      to: "yok",
    });
    assert.equal(r2.error?.code, "TARGET_NOT_FOUND");
  });

  it("the router rejects invalid schemas with INVALID_PAYLOAD", async () => {
    const env = setup();
    const res = await env.send("a", "r1", MESSAGE_ROUTES.send, {
      messageId: "",
      mode: "INSECURE",
      nonce: null,
      payload: "x",
    });
    assert.equal(res.error?.code, "INVALID_PAYLOAD");
  });
});
