import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KeyExchangeOrchestrator,
  verifyEcdsaP256Sha256Base64,
} from "@kripto/crypto";
import {
  buildCertificateSigningBytes,
  buildHandshakeTranscriptBytes,
  PROTOCOL_VERSION,
} from "@kripto/protocol";
import type { KeyExchangeMethod } from "@kripto/protocol";
import type { WebSocket } from "ws";
import {
  HANDSHAKE_ROUTES,
  HandshakeController,
} from "../controllers/handshake-controller.ts";
import { MessageRouter } from "../router/message-router.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";
import { RequestContext } from "../transport/request-context.ts";
import {
  createTestServerIdentity,
  deriveTestSessionKey,
  makeHandshakeNonce,
  QuietLogger,
} from "./test-helpers.ts";

interface RecordedResponse {
  re: string;
  ok: boolean;
  data?: any;
  error?: PacketError;
}

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const fromB64 = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

async function setup() {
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
  const ca = await createTestServerIdentity();
  const controller = new HandshakeController({
    sessionStore,
    kxOrchestrator: orchestrator,
    serverIdentity: ca.serverIdentity,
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

  return {
    responses,
    last,
    sender,
    socket,
    sessionStore,
    session,
    orchestrator,
    ca,
    controller,
    newCtx,
  };
}

const EXPECTED_PACKET_BYTES: Record<KeyExchangeMethod, number> = {
  ECDH: 65 + 65,
  "DH-2048": 256 + 256,
  "RSA-2048": 294 + 256,
  "KYBER-768": 1184 + 1088,
};

const METHODS: KeyExchangeMethod[] = [
  "RSA-2048",
  "DH-2048",
  "ECDH",
  "KYBER-768",
];

async function runClientHandshake(
  env: Awaited<ReturnType<typeof setup>>,
  method: KeyExchangeMethod,
) {
  const clientSide = env.orchestrator.getStrategy(method);
  const twoRound = env.orchestrator.requiresServerKeyRound(method);
  const clientNonce = makeHandshakeNonce();

  let begin;
  let serverPublicKeyBase64: string;
  let round1ServerNonce: string | undefined;

  if (twoRound) {
    await env.controller.handleServerInit(env.newCtx(), {
      method: method as "RSA-2048" | "KYBER-768",
      clientNonce,
    });
    assert.equal(env.last().ok, true, "server-key response should succeed");
    serverPublicKeyBase64 = env.last().data.serverPublicKey;
    round1ServerNonce = env.last().data.serverNonce;
    assert.equal(fromB64(round1ServerNonce as string).byteLength, 32);
    assert.deepEqual(env.last().data.serverCert, env.ca.serverIdentity.cert);
    begin = await clientSide.clientBegin(fromB64(serverPublicKeyBase64));
  } else {
    begin = await clientSide.clientBegin(null);
    serverPublicKeyBase64 = "";
  }

  const clientPayloadBase64 = b64(begin.clientPayload);
  await env.controller.handleKeyExchange(env.newCtx(), {
    method,
    clientPayload: clientPayloadBase64,
    clientNonce,
  });
  const response = env.last();

  let clientKey: Uint8Array | undefined;
  if (response.ok) {
    const serverPayload = response.data.serverPayload;
    const serverNonce = response.data.serverNonce as string;
    assert.equal(fromB64(serverNonce).byteLength, 32);
    if (twoRound) {
      assert.equal(serverNonce, round1ServerNonce);
    } else {
      serverPublicKeyBase64 = serverPayload;
    }

    // Verify serverCert against pinned Root CA
    const { signatureBase64, ...certBody } = response.data.serverCert;
    assert.equal(
      await verifyEcdsaP256Sha256Base64(
        env.ca.rootCaPublicKeyBase64,
        buildCertificateSigningBytes(certBody),
        signatureBase64,
      ),
      true,
    );

    // Verify transcript signature against serverCert public key
    const transcriptBytes = buildHandshakeTranscriptBytes({
      method,
      clientId: "client-1",
      clientNonce,
      serverNonce,
      serverPublicKeyBase64,
      clientPayloadBase64,
      serverCertSignatureBase64: signatureBase64,
    });
    assert.equal(
      await verifyEcdsaP256Sha256Base64(
        response.data.serverCert.publicKeyBase64,
        transcriptBytes,
        response.data.transcriptSignature,
      ),
      true,
    );

    const clientSecret = await clientSide.clientFinish(
      begin.state,
      serverPayload === null ? null : fromB64(serverPayload),
    );
    clientKey = await deriveTestSessionKey(
      clientSecret,
      "client-1",
      method,
      clientNonce,
      serverNonce,
    );
  }
  return { response, clientKey, begin, clientNonce };
}

describe("HandshakeController — signed end-to-end handshake with four methods", () => {
  for (const method of METHODS) {
    it(`${method}: derives identical nonce-bound HKDF AES-128-GCM key and verifies cert + transcript signature`, async () => {
      const env = await setup();
      const { response, clientKey } = await runClientHandshake(env, method);

      assert.equal(response.ok, true);
      assert.equal(response.data.method, method);
      assert.equal(response.data.packetBytes, EXPECTED_PACKET_BYTES[method]);
      assert.equal(typeof response.data.keyGenMs, "number");
      assert.equal(typeof response.data.exchangeMs, "number");
      assert.ok(response.data.exchangeMs >= 0);

      const twoRound = env.orchestrator.requiresServerKeyRound(method);
      assert.equal(response.data.serverPayload === null, twoRound);

      assert.equal(env.session.mode, "SECURE");
      assert.equal(env.session.kxMethod, method);
      assert.equal(env.session.isReady(), true);
      assert.equal(env.session.aesKey?.length, 16);
      assert.equal(env.session.sendSeq, 0);
      assert.equal(env.session.recvSeq, 0);
      assert.equal(
        toHex(env.session.aesKey as Uint8Array),
        toHex(clientKey as Uint8Array),
      );
      assert.equal(env.session.pendingKxState, null);
    });
  }
});

describe("HandshakeController — error cases & rekey seq reset", () => {
  it("RSA: returns HANDSHAKE_REQUIRED when server-key step is skipped", async () => {
    const env = await setup();
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "RSA-2048",
      clientPayload: b64(new Uint8Array(256)),
      clientNonce: makeHandshakeNonce(),
    });
    assert.equal(env.last().ok, false);
    assert.equal(env.last().error?.code, "HANDSHAKE_REQUIRED");
    assert.equal(env.session.aesKey, null);
  });

  it("returns HANDSHAKE_REQUIRED when server-key and complete methods differ", async () => {
    const env = await setup();
    const clientNonce = makeHandshakeNonce();
    await env.controller.handleServerInit(env.newCtx(), {
      method: "KYBER-768",
      clientNonce,
    });
    assert.equal(env.last().ok, true);
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "RSA-2048",
      clientPayload: b64(new Uint8Array(256)),
      clientNonce,
    });
    assert.equal(env.last().error?.code, "HANDSHAKE_REQUIRED");
    assert.equal(env.session.aesKey, null);
  });

  it("rejects mismatched clientNonce between round 1 and round 2 with INVALID_PAYLOAD", async () => {
    const env = await setup();
    await env.controller.handleServerInit(env.newCtx(), {
      method: "KYBER-768",
      clientNonce: makeHandshakeNonce(),
    });
    assert.equal(env.last().ok, true);
    const clientSide = env.orchestrator.getStrategy("KYBER-768");
    const begin = await clientSide.clientBegin(
      fromB64(env.last().data.serverPublicKey),
    );
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "KYBER-768",
      clientPayload: b64(begin.clientPayload),
      clientNonce: makeHandshakeNonce(),
    });
    assert.equal(env.last().ok, false);
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");
    assert.equal(env.session.aesKey, null);
    assert.equal(env.session.pendingKxState, null);
  });

  it("rejects invalid Base64 with INVALID_PAYLOAD", async () => {
    const env = await setup();
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "ECDH",
      clientPayload: "bu base64 degil!!",
      clientNonce: makeHandshakeNonce(),
    });
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");
    assert.equal(env.session.aesKey, null);
  });

  it("ECDH: rejects points not on the curve with INVALID_PAYLOAD", async () => {
    const env = await setup();
    const offCurve = new Uint8Array(65);
    offCurve[0] = 0x04;
    offCurve[64] = 1;
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "ECDH",
      clientPayload: b64(offCurve),
      clientNonce: makeHandshakeNonce(),
    });
    assert.equal(env.last().ok, false);
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");
    assert.equal(env.session.aesKey, null);
  });

  it("Kyber: corrupted ciphertext produces mismatched keys (implicit rejection)", async () => {
    const env = await setup();
    const clientNonce = makeHandshakeNonce();
    await env.controller.handleServerInit(env.newCtx(), {
      method: "KYBER-768",
      clientNonce,
    });
    const serverNonce = env.last().data.serverNonce as string;
    const clientSide = env.orchestrator.getStrategy("KYBER-768");
    const begin = await clientSide.clientBegin(
      fromB64(env.last().data.serverPublicKey),
    );

    const tampered = new Uint8Array(begin.clientPayload);
    tampered[100] ^= 0xff;
    await env.controller.handleKeyExchange(env.newCtx(), {
      method: "KYBER-768",
      clientPayload: b64(tampered),
      clientNonce,
    });
    assert.equal(env.last().ok, true);

    const clientKey = await deriveTestSessionKey(
      await clientSide.clientFinish(begin.state, null),
      "client-1",
      "KYBER-768",
      clientNonce,
      serverNonce,
    );
    assert.notEqual(toHex(env.session.aesKey as Uint8Array), toHex(clientKey));
  });

  it("rekeying zeroes the old key, installs the new key, and resets sendSeq/recvSeq to 0", async () => {
    const env = await setup();
    await runClientHandshake(env, "ECDH");
    const firstKey = env.session.aesKey as Uint8Array;
    const firstKeyHex = toHex(firstKey);
    env.session.sendSeq = 7;
    env.session.recvSeq = 5;

    const second = await runClientHandshake(env, "ECDH");
    assert.equal(
      toHex(env.session.aesKey as Uint8Array),
      toHex(second.clientKey as Uint8Array),
    );
    assert.notEqual(toHex(env.session.aesKey as Uint8Array), firstKeyHex);
    assert.equal(firstKey.every((byte) => byte === 0), true);
    assert.equal(env.session.sendSeq, 0);
    assert.equal(env.session.recvSeq, 0);
  });
});

describe("HandshakeController — mode selection & router integration", () => {
  function makeReq(id: string, type: string, data: unknown): Buffer {
    return Buffer.from(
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
  }

  it("a SECURE session is not ready until a key is established, while an INSECURE session is ready", async () => {
    const env = await setup();
    env.controller.handleSetMode(env.newCtx(), { mode: "SECURE" });
    assert.equal(env.last().ok, true);
    assert.equal(env.session.mode, "SECURE");
    assert.equal(env.session.isReady(), false);

    env.controller.handleSetMode(env.newCtx(), { mode: "INSECURE" });
    assert.equal(env.session.mode, "INSECURE");
    assert.equal(env.session.isReady(), true);
  });

  it("register() enforces clientNonce schema validation and completes handshake", async () => {
    const env = await setup();
    const router = new MessageRouter(env.sessionStore, new QuietLogger());
    env.controller.register(router);

    // Missing clientNonce must be rejected by schema
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a0", HANDSHAKE_ROUTES.serverKey, { method: "KYBER-768" }),
      env.sender,
    );
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");

    // Valid server-key
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a1", HANDSHAKE_ROUTES.serverKey, {
        method: "KYBER-768",
        clientNonce: makeHandshakeNonce(),
      }),
      env.sender,
    );
    assert.equal(env.last().re, "a1");
    assert.equal(env.last().ok, true);
    assert.equal(fromB64(env.last().data.serverPublicKey).length, 1184);

    // ECDH does not have a server-key round
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a2", HANDSHAKE_ROUTES.serverKey, {
        method: "ECDH",
        clientNonce: makeHandshakeNonce(),
      }),
      env.sender,
    );
    assert.equal(env.last().error?.code, "INVALID_PAYLOAD");

    // set-mode
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a3", HANDSHAKE_ROUTES.setMode, { mode: "SECURE" }),
      env.sender,
    );
    assert.equal(env.last().ok, true);
    assert.equal(env.session.mode, "SECURE");

    // complete: ECDH in one round
    const begin = await env.orchestrator.getStrategy("ECDH").clientBegin(null);
    await router.dispatch(
      env.socket,
      "client-1",
      makeReq("a4", HANDSHAKE_ROUTES.complete, {
        method: "ECDH",
        clientPayload: b64(begin.clientPayload),
        clientNonce: makeHandshakeNonce(),
      }),
      env.sender,
    );
    assert.equal(env.last().ok, true);
    assert.equal(env.session.isReady(), true);
    assert.equal(env.session.kxMethod, "ECDH");
  });

  it("replies before broadcasting onSecurityChanged and suppresses no-op broadcasts on same-method rekey", async () => {
    const events: string[] = [];
    const sender: PacketSender = {
      sendRes(_socket, re, ok) {
        events.push(`res:${re}:${ok}`);
      },
      sendPush() {},
    };
    const socket = { readyState: 1 } as unknown as WebSocket;
    const sessionStore = new SessionStore();
    const session = sessionStore.upsert("client-order", "Ali", socket);
    const orchestrator = new KeyExchangeOrchestrator();
    const ca = await createTestServerIdentity();
    const controller = new HandshakeController({
      sessionStore,
      kxOrchestrator: orchestrator,
      serverIdentity: ca.serverIdentity,
      logger: new QuietLogger(),
      onSecurityChanged: (clientId) => {
        events.push(`security-changed:${clientId}`);
      },
    });

    const mkCtx = (reqId: string) =>
      new RequestContext({
        clientId: "client-order",
        socket,
        session,
        reqId,
        sender,
      });

    // 1. INSECURE -> SECURE set-mode (no key yet): public security state stays (false, null), so 0 broadcasts
    controller.handleSetMode(mkCtx("m1"), { mode: "SECURE" });
    assert.deepEqual(events, ["res:m1:true"]);
    events.length = 0;

    // 2. Initial ECDH handshake: res arrives BEFORE onSecurityChanged (1 broadcast)
    const begin1 = await orchestrator.getStrategy("ECDH").clientBegin(null);
    await controller.handleKeyExchange(mkCtx("k1"), {
      method: "ECDH",
      clientPayload: b64(begin1.clientPayload),
      clientNonce: makeHandshakeNonce(),
    });
    assert.deepEqual(events, ["res:k1:true", "security-changed:client-order"]);
    events.length = 0;

    // 3. Same-method rekey (ECDH -> ECDH): res arrives, 0 broadcasts because (secure, method) unchanged
    const begin2 = await orchestrator.getStrategy("ECDH").clientBegin(null);
    await controller.handleKeyExchange(mkCtx("k2"), {
      method: "ECDH",
      clientPayload: b64(begin2.clientPayload),
      clientNonce: makeHandshakeNonce(),
    });
    assert.deepEqual(events, ["res:k2:true"]);
    events.length = 0;

    // 4. Method switch (ECDH -> DH-2048): res arrives BEFORE onSecurityChanged (1 broadcast)
    const begin3 = await orchestrator.getStrategy("DH-2048").clientBegin(null);
    await controller.handleKeyExchange(mkCtx("k3"), {
      method: "DH-2048",
      clientPayload: b64(begin3.clientPayload),
      clientNonce: makeHandshakeNonce(),
    });
    assert.deepEqual(events, ["res:k3:true", "security-changed:client-order"]);
    events.length = 0;

    // 5. Downgrade SECURE -> INSECURE: res arrives BEFORE onSecurityChanged (1 broadcast)
    controller.handleSetMode(mkCtx("m2"), { mode: "INSECURE" });
    assert.deepEqual(events, ["res:m2:true", "security-changed:client-order"]);
  });
});
