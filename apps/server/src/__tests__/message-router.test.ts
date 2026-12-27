import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { WebSocket } from "ws";
import { PROTOCOL_VERSION, setModeSchema } from "@kripto/protocol";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";

interface RecordedResponse {
  re: string;
  ok: boolean;
  data?: unknown;
  error?: PacketError;
}

function createMockSocket(): WebSocket {
  return { readyState: 1 } as unknown as WebSocket;
}

function createMockSender() {
  const responses: RecordedResponse[] = [];
  const pushes: Array<{ type: string; data: unknown }> = [];

  const sender: PacketSender = {
    sendRes(_socket, re, ok, data, error) {
      responses.push({ re, ok, data, error });
    },
    sendPush(_socket, type, data) {
      pushes.push({ type, data });
    },
  };

  return { sender, responses, pushes };
}

function makeReqBuffer(id: string, type: string, data: unknown): Buffer {
  return Buffer.from(
    JSON.stringify({
      v: PROTOCOL_VERSION,
      kind: "req",
      id,
      type,
      ts: Date.now(),
      data,
    }),
    "utf8"
  );
}

describe("@kripto/server - MessageRouter & SessionStore", () => {
  it("returns BAD_FRAME and skips the handler when maxFrameBytes is exceeded", async () => {
    const sessionStore = new SessionStore();
    const logger = new ServerLogger();
    const router = new MessageRouter(sessionStore, logger, 128);
    const socket = createMockSocket();
    const { sender, responses } = createMockSender();

    sessionStore.upsert("client-1", "Ali", socket);

    let handlerCalled = false;
    router.register("session.set-mode", setModeSchema, () => {
      handlerCalled = true;
    });

    const oversizedFrame = makeReqBuffer("req-big", "session.set-mode", {
      mode: "SECURE",
      padding: "x".repeat(200),
    });

    await router.dispatch(socket, "client-1", oversizedFrame, sender);

    assert.equal(handlerCalled, false);
    assert.equal(responses.length, 1);
    const res = responses[0];
    assert.ok(res);
    assert.equal(res.ok, false);
    assert.equal(res.error?.code, "BAD_FRAME");
  });

  it("returns UNKNOWN_TYPE for unknown routes and INVALID_PAYLOAD for invalid data", async () => {
    const sessionStore = new SessionStore();
    const logger = new ServerLogger();
    const router = new MessageRouter(sessionStore, logger);
    const socket = createMockSocket();
    const { sender, responses } = createMockSender();

    sessionStore.upsert("client-1", "Ali", socket);
    router.register("session.set-mode", setModeSchema, (ctx) => {
      ctx.replyOk();
    });

    await router.dispatch(
      socket,
      "client-1",
      makeReqBuffer("req-unknown", "olmayan.komut", {}),
      sender
    );

    await router.dispatch(
      socket,
      "client-1",
      makeReqBuffer("req-invalid", "session.set-mode", { mode: "GECERSIZ" }),
      sender
    );

    assert.equal(responses.length, 2);

    const unknownRes = responses[0];
    assert.ok(unknownRes);
    assert.equal(unknownRes.ok, false);
    assert.equal(unknownRes.re, "req-unknown");
    assert.equal(unknownRes.error?.code, "UNKNOWN_TYPE");

    const invalidRes = responses[1];
    assert.ok(invalidRes);
    assert.equal(invalidRes.ok, false);
    assert.equal(invalidRes.re, "req-invalid");
    assert.equal(invalidRes.error?.code, "INVALID_PAYLOAD");
  });

  it("updates the session security context and manages isReady for valid requests", async () => {
    const sessionStore = new SessionStore();
    const logger = new ServerLogger();
    const router = new MessageRouter(sessionStore, logger);
    const socket = createMockSocket();
    const { sender, responses } = createMockSender();

    const session = sessionStore.upsert("client-1", "Ali", socket);
    assert.equal(session.isReady(), true);

    router.register("session.set-mode", setModeSchema, (ctx, payload) => {
      sessionStore.setSecurityContext(ctx.clientId, payload.mode, null, null);
      ctx.replyOk({ mode: payload.mode });
    });

    await router.dispatch(
      socket,
      "client-1",
      makeReqBuffer("req-mode", "session.set-mode", { mode: "SECURE" }),
      sender
    );

    assert.equal(responses.length, 1);
    const okRes = responses[0];
    assert.ok(okRes);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.re, "req-mode");
    assert.deepEqual(okRes.data, { mode: "SECURE" });

    // SECURE session must not be ready until a 16-byte AES key is installed
    assert.equal(session.isReady(), false);

    sessionStore.setSecurityContext("client-1", "SECURE", "ECDH", new Uint8Array(16).fill(5));
    assert.equal(session.isReady(), true);

    session.clearKey();
    assert.equal(session.isReady(), false);
  });

  it("closing the old socket after reconnecting does not remove the new active session", () => {
    const sessionStore = new SessionStore();
    const oldSocket = createMockSocket();
    const newSocket = createMockSocket();

    sessionStore.upsert("client-1", "Ali", oldSocket);
    sessionStore.upsert("client-1", "Ali", newSocket);

    const removedOld = sessionStore.removeIfMatch("client-1", oldSocket);
    assert.equal(removedOld, false);
    assert.equal(sessionStore.get("client-1")?.socket, newSocket);

    const removedNew = sessionStore.removeIfMatch("client-1", newSocket);
    assert.equal(removedNew, true);
    assert.equal(sessionStore.get("client-1"), undefined);
  });
});