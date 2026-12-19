import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { WebSocket } from "ws";
import { deriveAesKey, KeyExchangeOrchestrator } from "@kripto/crypto";
import { PROTOCOL_VERSION } from "@kripto/protocol";
import type { KeyExchangeMethod } from "@kripto/protocol";
import { HANDSHAKE_ROUTES, HandshakeController } from "../controllers/handshake-controller.ts";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";
import { RequestContext } from "../transport/request-context.ts";

interface RecordedResponse {
  re: string;
  ok: boolean;
  data?: any;
  error?: PacketError;
}

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const fromB64 = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

// Test çıktısı gürültülü olmasın diye sessiz logger.
class QuietLogger extends ServerLogger {
  override logHandshake(): void {}
  override logError(): void {}
}

function setup() {
  const responses: RecordedResponse[] = [];
  const sender: PacketSender = {
    sendRes(_socket, re, ok, data, error) {
      responses.push({ re, ok, data, error });
    },
    sendPush() {},
  };
  const socket = { readyState: 1 } as unknown as WebSocket;
  const sessionStore = new SessionStore();
  const session = sessionStore.upsert("client-1", "Ali", socket);
  const orchestrator = new KeyExchangeOrchestrator();
  const controller = new HandshakeController({
    sessionStore,
    kxOrchestrator: orchestrator,
    logger: new QuietLogger(),
  });

  let counter = 0;
  const newCtx = () =>
    new RequestContext({
      clientId: "client-1",
      socket,
      session,
      reqId: `r${++counter}`,
      sender,
    });
  const last = () => responses[responses.length - 1] as RecordedResponse;

  return { responses, last, sender, socket, sessionStore, session, orchestrator, controller, newCtx };
}

const EXPECTED_PACKET_BYTES: Record<KeyExchangeMethod, number> = {
  "ECDH": 65 + 65,
  "DH-2048": 256 + 256,
  "RSA-2048": 294 + 256,
  "KYBER-768": 1184 + 1088,
};

const METHODS: KeyExchangeMethod[] = ["RSA-2048", "DH-2048", "ECDH", "KYBER-768"];

/** İstemci tarafını simüle eder; sunucuyla aynı AES anahtarını bulup bulmadığını döndürür. */
async function runClientHandshake(env: ReturnType<typeof setup>, method: KeyExchangeMethod) {
  const clientSide = env.orchestrator.getStrategy(method);
  const twoRound = env.orchestrator.requiresServerKeyRound(method);

  let begin;
  if (twoRound) {
    await env.controller.handleServerInit(env.newCtx(), { method: method as "RSA-2048" | "KYBER-768" });
    assert.equal(env.last().ok, true, "server-key yanıtı başarılı olmalı");
    begin = await clientSide.clientBegin(fromB64(env.last().data.serverPublicKey));
  } else {
    begin = await clientSide.clientBegin(null);
  }

  await env.controller.handleKeyExchange(env.newCtx(), {
    method,
    clientPayload: b64(begin.clientPayload),
  });
  const response = env.last();

  let clientSecret: Uint8Array | undefined;
  if (response.ok) {
    const serverPayload = response.data.serverPayload;
    clientSecret = await clientSide.clientFinish(
      begin.state,
      serverPayload === null ? null : fromB64(serverPayload)
    );
  }
  const clientKey =
    clientSecret === undefined ? undefined : await deriveAesKey(clientSecret, "client-1", method);
  return { response, clientKey, begin };
}

describe("HandshakeController — end-to-end handshake with four methods", () => {
  for (const method of METHODS) {
    it(`${method}: server and client derive the same AES key and the session becomes SECURE`, async () => {
      const env = setup();
      const { response, clientKey } = await runClientHandshake(env, method);

      assert.equal(response.ok, true);
      assert.equal(response.data.method, method);
      assert.equal(response.data.packetBytes, EXPECTED_PACKET_BYTES[method]);
      assert.equal(typeof response.data.keyGenMs, "number");
      assert.equal(typeof response.data.exchangeMs, "number");
      assert.ok(response.data.exchangeMs >= 0);

      // RSA/Kyber: serverPayload null; ECDH/DH: Base64 sunucu açık değeri
      const twoRound = env.orchestrator.requiresServerKeyRound(method);
      assert.equal(response.data.serverPayload === null, twoRound);

      assert.equal(env.session.mode, "SECURE");
      assert.equal(env.session.kxMethod, method);
      assert.equal(env.session.isReady(), true);
      assert.equal(env.session.aesKey?.length, 16);
      assert.equal(toHex(env.session.aesKey as Uint8Array), toHex(clientKey as Uint8Array));
      assert.equal(env.session.pendingKxState, null);
    });
  }
});

describe("HandshakeController — error cases", () => {
  it("RSA: returns HANDSHAKE_REQUIRED and does not establish a key when the server-key step is skipped", async () => {
    const env = setup();
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "RSA-2048",
      clientPayload: b64(new Uint8Array(256)),
    });
    assert.equal(env.last().ok, false);
    assert.equal(env.last().error?.code, "HANDSHAKE_REQUIRED");
    assert.equal(env.session.aesKey, null);
  });

  it("returns HANDSHAKE_REQUIRED when the server-key and complete methods differ", async () => {
    const env = setup();
    await env.controller.handleServerInit(env.newCtx(), { method: "KYBER-768" });
    assert.equal(env.last().ok, true);
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "RSA-2048",
      clientPayload: b64(new Uint8Array(256)),
    });
    assert.equal(env.last().error?.code, "HANDSHAKE_REQUIRED");
    assert.equal(env.session.aesKey, null);
  });

  it("rejects invalid Base64 with INVALID_PAYLOAD", async () => {
    const env = setup();
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "ECDH",
      clientPayload: "bu base64 degil!!",
    });
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");
    assert.equal(env.session.aesKey, null);
  });

  it("ECDH: rejects points not on the curve with INVALID_PAYLOAD", async () => {
    const env = setup();
    const offCurve = new Uint8Array(65);
    offCurve[0] = 0x04;
    offCurve[64] = 1;
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "ECDH",
      clientPayload: b64(offCurve),
    });
    assert.equal(env.last().ok, false);
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");
    assert.equal(env.session.aesKey, null);
  });

  it("Kyber: a corrupted ciphertext does not throw but produces mismatched keys (implicit rejection)", async () => {
    const env = setup();
    await env.controller.handleServerInit(env.newCtx(), { method: "KYBER-768" });
    const clientSide = env.orchestrator.getStrategy("KYBER-768");
    const begin = await clientSide.clientBegin(fromB64(env.last().data.serverPublicKey));

    const tampered = new Uint8Array(begin.clientPayload);
    tampered[100] ^= 0xff;
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "KYBER-768",
      clientPayload: b64(tampered),
    });
    assert.equal(env.last().ok, true);

    const clientKey = await deriveAesKey(
      await clientSide.clientFinish(begin.state, null),
      "client-1",
      "KYBER-768"
    );
    assert.notEqual(toHex(env.session.aesKey as Uint8Array), toHex(clientKey));
  });

  it("replacing a key exchange removes the old key and activates the new one", async () => {
    const env = setup();
    await runClientHandshake(env, "ECDH");
    const firstKey = env.session.aesKey as Uint8Array;
    const firstKeyHex = toHex(firstKey);

    const second = await runClientHandshake(env, "ECDH");
    assert.equal(toHex(env.session.aesKey as Uint8Array), toHex(second.clientKey as Uint8Array));
    assert.notEqual(toHex(env.session.aesKey as Uint8Array), firstKeyHex);
    assert.equal(firstKey.every((byte) => byte === 0), true, "eski anahtar sıfırlanmalı");
  });
});

describe("HandshakeController — mode selection", () => {
  it("a SECURE session is not ready until a key is established, while an INSECURE session is ready", () => {
    const env = setup();
    env.controller.handleSetMode(env.newCtx(), { mode: "SECURE" });
    assert.equal(env.last().ok, true);
    assert.equal(env.session.mode, "SECURE");
    assert.equal(env.session.isReady(), false);

    env.controller.handleSetMode(env.newCtx(), { mode: "INSECURE" });
    assert.equal(env.session.mode, "INSECURE");
    assert.equal(env.session.isReady(), true);
  });
});

describe("HandshakeController — router integration", () => {
  function makeReq(id: string, type: string, data: unknown): Buffer {
    return Buffer.from(
      JSON.stringify({ v: PROTOCOL_VERSION, kind: "req", id, type, ts: Date.now(), data }),
      "utf8"
    );
  }

  it("register() binds all three routes and runs the schema/controller chain", async () => {
    const env = setup();
    const router = new MessageRouter(env.sessionStore, new QuietLogger());
    env.controller.register(router);

    // server-key: geçerli
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a1", HANDSHAKE_ROUTES.serverKey, { method: "KYBER-768" }),
      env.sender
    );
    assert.equal(env.last().re, "a1");
    assert.equal(env.last().ok, true);
    assert.equal(fromB64(env.last().data.serverPublicKey).length, 1184);

    // server-key: ECDH'nin sunucu anahtarı turu yok -> şema reddeder
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a2", HANDSHAKE_ROUTES.serverKey, { method: "ECDH" }),
      env.sender
    );
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");

    // set-mode
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a3", HANDSHAKE_ROUTES.setMode, { mode: "SECURE" }),
      env.sender
    );
    assert.equal(env.last().ok, true);
    assert.equal(env.session.mode, "SECURE");

    // complete: ECDH tek turda
    const begin = await env.orchestrator.getStrategy("ECDH").clientBegin(null);
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a4", HANDSHAKE_ROUTES.complete, {
        method: "ECDH",
        clientPayload: b64(begin.clientPayload),
      }),
      env.sender
    );
    assert.equal(env.last().ok, true);
    assert.equal(env.session.isReady(), true);
    assert.equal(env.session.kxMethod, "ECDH");
  });
});
