import type { IncomingMessage } from "node:http";
import {
  createPush,
  createResError,
  createResSuccess,
  MAX_FRAME_BYTES,
} from "@kripto/protocol";
import { WebSocket, WebSocketServer } from "ws";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "./packet-sender.ts";

export class SocketGateway implements PacketSender {
  private wss: WebSocketServer | null = null;
  private readonly messageQueues = new Map<WebSocket, Promise<void>>();
  private readonly sessionStore: SessionStore;
  private readonly router: MessageRouter;
  private readonly logger: ServerLogger;
  private readonly maxFrameBytes: number;
  private onDisconnectHandler: ((clientId: string) => void) | null = null;

  constructor(
    sessionStore: SessionStore,
    router: MessageRouter,
    logger: ServerLogger,
    maxFrameBytes: number = MAX_FRAME_BYTES,
  ) {
    this.sessionStore = sessionStore;
    this.router = router;
    this.logger = logger;
    this.maxFrameBytes = maxFrameBytes;
  }

  public setOnDisconnect(handler: ((clientId: string) => void) | null): void {
    this.onDisconnectHandler = handler;
  }

  public getBoundPort(): number | null {
    const address = this.wss?.address();
    if (address && typeof address === "object" && "port" in address) {
      return address.port;
    }
    return null;
  }

  public listen(port: number, host = "0.0.0.0"): Promise<void> {
    if (this.wss) {
      return Promise.reject(new Error("SocketGateway zaten dinliyor."));
    }

    return new Promise((resolve, reject) => {
      const wss = new WebSocketServer({
        port,
        host,
        maxPayload: this.maxFrameBytes,
      });

      this.wss = wss;

      const onStartupError = (err: Error) => {
        if (this.wss === wss) {
          this.wss = null;
        }
        reject(err);
      };

      wss.once("error", onStartupError);
      wss.once("listening", () => {
        wss.off("error", onStartupError);
        wss.on("error", (err) => {
          this.logger.logError("gateway", err);
        });
        resolve();
      });

      wss.on("connection", (socket, req) => {
        this.handleConnection(socket, req);
      });
    });
  }

  public close(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.wss) {
        resolve();
        return;
      }
      const server = this.wss;
      this.wss = null;
      this.messageQueues.clear();

      for (const client of server.clients) {
        client.terminate();
      }

      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  }

  public sendRes(
    socket: WebSocket,
    re: string,
    ok: boolean,
    data?: unknown,
    error?: PacketError,
  ): void {
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }
    const envelope = ok
      ? createResSuccess(re, data ?? {})
      : createResError(
          re,
          error?.code ?? "BAD_FRAME",
          error?.message ?? "Bilinmeyen hata",
        );

    socket.send(JSON.stringify(envelope));
  }

  public sendPush(socket: WebSocket, type: string, data: unknown): void {
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }
    const envelope = createPush(type, data);
    socket.send(JSON.stringify(envelope));
  }

  public broadcastClientList(): void {
    const clients = this.sessionStore.getClientSummaries();
    for (const session of this.sessionStore.getAll()) {
      this.sendPush(session.socket, "clients.list", { clients });
    }
  }

  private handleConnection(socket: WebSocket, req: IncomingMessage): void {
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
    } catch {
      this.sendRes(socket, "", false, undefined, {
        code: "BAD_FRAME",
        message: "Geçersiz bağlantı URL'si.",
      });
      socket.close(1008, "Geçersiz URL");
      return;
    }

    const clientId = url.searchParams.get("clientId")?.trim();
    const name = url.searchParams.get("name")?.trim() || clientId || "Anonim";

    if (!clientId) {
      this.sendRes(socket, "", false, undefined, {
        code: "BAD_FRAME",
        message: "Bağlantı için 'clientId' query parametresi zorunludur.",
      });
      socket.close(1008, "clientId gerekli");
      return;
    }

    const previous = this.sessionStore.get(clientId);
    this.sessionStore.upsert(clientId, name, socket);
    if (previous && previous.socket !== socket) {
      this.messageQueues.delete(previous.socket);
      if (
        previous.socket.readyState === WebSocket.OPEN ||
        previous.socket.readyState === WebSocket.CONNECTING
      ) {
        previous.socket.close(1000, "Yeni bağlantı açıldı");
      }
    }

    this.logger.logConnection(clientId, "CONNECTED", name);
    this.broadcastClientList();

    socket.on("message", (rawData) => {
      const buffer = Buffer.isBuffer(rawData)
        ? rawData
        : Array.isArray(rawData)
          ? Buffer.concat(rawData)
          : Buffer.from(rawData);

      this.enqueueMessage(socket, clientId, buffer);
    });

    socket.on("close", () => {
      this.handleClose(clientId, socket);
    });

    socket.on("error", (err) => {
      this.logger.logError(`socket:${clientId}`, err);
    });
  }

  private enqueueMessage(socket: WebSocket, clientId: string, raw: Buffer): void {
    const previous = this.messageQueues.get(socket) ?? Promise.resolve();
    const next = previous
      .then(() => this.router.dispatch(socket, clientId, raw, this))
      .catch((err) => {
        this.logger.logError(`queue:${clientId}`, err);
      })
      .finally(() => {
        if (this.messageQueues.get(socket) === next) {
          this.messageQueues.delete(socket);
        }
      });

    this.messageQueues.set(socket, next);
  }

  private handleClose(clientId: string, socket: WebSocket): void {
    this.messageQueues.delete(socket);
    const removed = this.sessionStore.removeIfMatch(clientId, socket);
    if (removed) {
      this.logger.logConnection(clientId, "DISCONNECTED");
      this.broadcastClientList();
      this.onDisconnectHandler?.(clientId);
    }
  }
}
