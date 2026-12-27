import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { WebSocket, type RawData } from "ws";
import {
  PROTOCOL_VERSION,
  setModeSchema,
  type PushEnvelope,
  type ResEnvelope,
} from "@kripto/protocol";
import { ServerLogger } from "../core/server-logger.ts";
import { MessageRouter } from "../router/message-router.ts";
import { SessionStore, type ClientSummary } from "../store/session-store.ts";
import { SocketGateway } from "../transport/socket-gateway.ts";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as AddressInfo;
      const port = addr.port;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
    srv.once("error", reject);
  });
}

function rawDataToString(raw: RawData): string {
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

class TestWsClient {
  public readonly ws: WebSocket;
  private readonly queue: Array<PushEnvelope | ResEnvelope> = [];
  private readonly waiters: Array<(msg: PushEnvelope | ResEnvelope) => void> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on("message", (raw) => {
      const parsed = JSON.parse(rawDataToString(raw)) as PushEnvelope | ResEnvelope;
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        this.queue.push(parsed);
      }
    });
  }

  public async waitOpen(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await once(this.ws, "open");
  }

  public nextMessage(timeoutMs = 2000): Promise<PushEnvelope | ResEnvelope> {
    const queued = this.queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(onMsg);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for message (${timeoutMs}ms)`));
      }, timeoutMs);

      const onMsg = (msg: PushEnvelope | ResEnvelope) => {
        clearTimeout(timer);
        resolve(msg);
      };

      this.waiters.push(onMsg);
    });
  }

  public sendReq(id: string, type: string, data: unknown): void {
    this.ws.send(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        kind: "req",
        id,
        type,
        ts: Date.now(),
        data,
      })
    );
  }

  public async close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return;
    const closed = once(this.ws, "close");
    this.ws.close();
    await closed;
  }
}

describe("@kripto/server - SocketGateway", () => {
  let port: number;
  let sessionStore: SessionStore;
  let router: MessageRouter;
  let gateway: SocketGateway;

  beforeEach(async () => {
    port = await getFreePort();
    const logger = new ServerLogger();
    sessionStore = new SessionStore();
    router = new MessageRouter(sessionStore, logger);
    gateway = new SocketGateway(sessionStore, router, logger);
    await gateway.listen(port, "127.0.0.1");
  });

  afterEach(async () => {
    await gateway.close();
  });

  it("rejects and closes clients that connect without a clientId parameter with BAD_FRAME", async () => {
    const anonymous = new TestWsClient(`ws://127.0.0.1:${port}/`);
    const closePromise = once(anonymous.ws, "close");

    const msg = await anonymous.nextMessage();
    assert.equal(msg.kind, "res");
    assert.equal(msg.ok, false);
    if (msg.kind === "res" && !msg.ok) {
      assert.equal(msg.error.code, "BAD_FRAME");
    }

    const [closeCode] = await closePromise;
    assert.equal(closeCode, 1008);
  });

  it("publishes the current clients.list when clients connect and disconnect", async () => {
    const ali = new TestWsClient(`ws://127.0.0.1:${port}/?clientId=ali&name=Ali`);
    await ali.waitOpen();

    const firstList = await ali.nextMessage();
    assert.equal(firstList.kind, "push");
    if (firstList.kind === "push") {
      assert.equal(firstList.type, "clients.list");
      const data = firstList.data as { clients: ClientSummary[] };
      assert.equal(data.clients.length, 1);
      assert.equal(data.clients[0]?.clientId, "ali");
    }

    const veli = new TestWsClient(`ws://127.0.0.1:${port}/?clientId=veli&name=Veli`);
    await veli.waitOpen();

    const aliAfterVeliJoin = await ali.nextMessage();
    const veliInitial = await veli.nextMessage();

    for (const msg of [aliAfterVeliJoin, veliInitial]) {
      assert.equal(msg.kind, "push");
      if (msg.kind === "push") {
        assert.equal(msg.type, "clients.list");
        const data = msg.data as { clients: ClientSummary[] };
        assert.deepEqual(
          data.clients.map((c) => c.clientId),
          ["ali", "veli"]
        );
      }
    }

    await veli.close();

    const aliAfterVeliLeave = await ali.nextMessage();
    assert.equal(aliAfterVeliLeave.kind, "push");
    if (aliAfterVeliLeave.kind === "push") {
      assert.equal(aliAfterVeliLeave.type, "clients.list");
      const data = aliAfterVeliLeave.data as { clients: ClientSummary[] };
      assert.deepEqual(
        data.clients.map((c) => c.clientId),
        ["ali"]
      );
    }

    await ali.close();
  });

  it("closing the old socket after reconnecting with the same clientId does not remove the new session", async () => {
    router.register("session.set-mode", setModeSchema, (ctx, payload) => {
      ctx.replyOk({ mode: payload.mode });
    });

    const aliOld = new TestWsClient(`ws://127.0.0.1:${port}/?clientId=ali&name=Ali`);
    await aliOld.waitOpen();
    await aliOld.nextMessage(); // initial clients.list

    const aliNew = new TestWsClient(`ws://127.0.0.1:${port}/?clientId=ali&name=Ali`);
    await aliNew.waitOpen();
    await aliNew.nextMessage(); // updated clients.list

    // Close the old socket; the new session must stay intact
    await aliOld.close();
    assert.ok(sessionStore.get("ali"));

    aliNew.sendReq("req-reconnect", "session.set-mode", { mode: "SECURE" });
    const res = await aliNew.nextMessage();
    assert.equal(res.kind, "res");
    if (res.kind === "res") {
      assert.equal(res.re, "req-reconnect");
      assert.equal(res.ok, true);
    }

    await aliNew.close();
  });

  it("per-client ordered message queues preserve packet order", async () => {
    router.register("session.set-mode", setModeSchema, async (ctx, payload) => {
      if (payload.mode === "SECURE") {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      ctx.replyOk({ mode: payload.mode });
    });

    const ali = new TestWsClient(`ws://127.0.0.1:${port}/?clientId=ali&name=Ali`);
    await ali.waitOpen();
    await ali.nextMessage(); // initial clients.list

    // Even if the first request takes 25ms, replies must arrive in send order
    ali.sendReq("req-1", "session.set-mode", { mode: "SECURE" });
    ali.sendReq("req-2", "session.set-mode", { mode: "INSECURE" });

    const res1 = await ali.nextMessage();
    const res2 = await ali.nextMessage();

    assert.equal(res1.kind, "res");
    assert.equal(res2.kind, "res");
    if (res1.kind === "res" && res2.kind === "res") {
      assert.equal(res1.re, "req-1");
      assert.equal(res2.re, "req-2");
    }

    await ali.close();
  });
});