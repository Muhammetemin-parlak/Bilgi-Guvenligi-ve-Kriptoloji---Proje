import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { WebSocket } from "ws";
import { ServerLogger } from "../core/server-logger.ts";
import { Session } from "../store/session.ts";
import { RequestContext } from "../transport/request-context.ts";
import type { PacketError, PacketSender } from "../transport/packet-sender.ts";

function captureConsole(fn: () => void): { logs: string[]; errors: string[] } {
  const logs: string[] = [];
  const errors: string[] = [];
  const origLog = console.log;
  const origError = console.error;

  console.log = (...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  };
  console.error = (...args: unknown[]) => {
    errors.push(args.map(String).join(" "));
  };

  try {
    fn();
  } finally {
    console.log = origLog;
    console.error = origError;
  }

  return { logs, errors };
}

describe("@kripto/server - ServerLogger & RequestContext", () => {
  it("ServerLogger bağlantı, el sıkışma, relay trafiği, dosya ve hata loglarını doğru formatlar", () => {
    const logger = new ServerLogger();
    const longPlain = "A".repeat(100);

    const { logs, errors } = captureConsole(() => {
      logger.logConnection("ali", "CONNECTED", "Ali");
      logger.logConnection("ali", "DISCONNECTED");
      logger.logHandshake("ali", "ECDH", 1.234, 4.567, 128);
      logger.logRelayTraffic("ali", "veli", "SECURE", longPlain, "deadbeef");
      logger.logRelayTraffic("ali", "veli", "INSECURE", "merhaba");
      logger.logFileSaved("tr-99", "rapor.pdf", 4096, "f".repeat(64));
      logger.logError("gateway", new Error("soket hatasi"));
      logger.logError("parser", "duz metin hata");
    });

    assert.equal(logs.length, 6);
    assert.match(logs[0] ?? "", /\[CONN\] CONNECTED -> ali \(Ali\)/);
    assert.match(logs[1] ?? "", /\[CONN\] DISCONNECTED -> ali$/);
    assert.match(
      logs[2] ?? "",
      /\[HANDSHAKE\] client=ali method=ECDH keyGen=1\.23ms exchange=4\.57ms bytes=128/
    );
    // 80 karakterden uzun düz metin önizlemesi kırpılmalı ve SECURE modda cipher görünmeli
    assert.match(logs[3] ?? "", /\[RELAY:SECURE\] ali -> veli \| plain="A{80}\.\.\." \| cipher=deadbeef/);
    assert.match(logs[4] ?? "", /\[RELAY:INSECURE\] ali -> veli \| plain="merhaba"/);
    assert.ok(!(logs[4] ?? "").includes("cipher="));
    assert.match(logs[5] ?? "", /\[FILE\] SAVED id=tr-99 name="rapor\.pdf" bytes=4096/);

    assert.equal(errors.length, 2);
    assert.match(errors[0] ?? "", /\[ERROR\] \[gateway\] soket hatasi/);
    assert.match(errors[1] ?? "", /\[ERROR\] \[parser\] duz metin hata/);
  });

  it("RequestContext replyOk, replyError ve push çağrılarını ilgili soketlere iletir", () => {
    const senderSocket = { readyState: 1 } as unknown as WebSocket;
    const targetSocket = { readyState: 1 } as unknown as WebSocket;
    const session = new Session("ali", "Ali", senderSocket);

    const sentRes: Array<{
      socket: WebSocket;
      re: string;
      ok: boolean;
      data?: unknown;
      error?: PacketError;
    }> = [];
    const sentPush: Array<{
      socket: WebSocket;
      type: string;
      data: unknown;
    }> = [];

    const sender: PacketSender = {
      sendRes(socket, re, ok, data, error) {
        sentRes.push({ socket, re, ok, data, error });
      },
      sendPush(socket, type, data) {
        sentPush.push({ socket, type, data });
      },
    };

    const ctx = new RequestContext({
      clientId: "ali",
      socket: senderSocket,
      session,
      reqId: "req-42",
      sender,
    });

    ctx.replyOk({ delivered: true });
    ctx.replyError("INVALID_PAYLOAD", "Eksik alan", true);
    ctx.push(targetSocket, "chat.message", { text: "Selam" });

    assert.equal(sentRes.length, 2);
    assert.equal(sentRes[0]?.socket, senderSocket);
    assert.equal(sentRes[0]?.re, "req-42");
    assert.equal(sentRes[0]?.ok, true);
    assert.deepEqual(sentRes[0]?.data, { delivered: true });

    assert.equal(sentRes[1]?.socket, senderSocket);
    assert.equal(sentRes[1]?.re, "req-42");
    assert.equal(sentRes[1]?.ok, false);
    assert.deepEqual(sentRes[1]?.error, {
      code: "INVALID_PAYLOAD",
      message: "Eksik alan",
      retryable: true,
    });

    assert.equal(sentPush.length, 1);
    assert.equal(sentPush[0]?.socket, targetSocket);
    assert.equal(sentPush[0]?.type, "chat.message");
    assert.deepEqual(sentPush[0]?.data, { text: "Selam" });
  });
});