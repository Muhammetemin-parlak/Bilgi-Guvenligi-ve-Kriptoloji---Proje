import {
  createServer as createHttpServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from "node:http";
import {
  createPush,
  createResError,
  createResSuccess,
  MAX_FRAME_BYTES,
} from "@kripto/protocol";
import { WebSocket, WebSocketServer } from "ws";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import {
  MediaAssetError,
  type MediaAssetKind,
  type MediaAssetStore,
} from "../store/media-asset-store.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketError, PacketSender } from "./packet-sender.ts";

function readLimitedBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > maxBytes) {
        req.resume();
        fail(
          new MediaAssetError(
            "TOO_LARGE",
            `Görsel boyutu üst sınırı (${maxBytes} bayt) aşıyor.`,
          ),
        );
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(new Uint8Array(Buffer.concat(chunks, total)));
    });

    req.on("error", (err) => fail(err));
    req.on("aborted", () =>
      fail(new MediaAssetError("INVALID_IMAGE", "Yükleme bağlantısı kesildi.")),
    );
  });
}

export class SocketGateway implements PacketSender {
  private httpServer: HttpServer | null = null;
  private wss: WebSocketServer | null = null;
  private readonly messageQueues = new Map<WebSocket, Promise<void>>();
  private readonly sessionStore: SessionStore;
  private readonly router: MessageRouter;
  private readonly logger: ServerLogger;
  private readonly maxFrameBytes: number;
  private readonly mediaAssets: MediaAssetStore | null;
  private onDisconnectHandler: ((clientId: string) => void) | null = null;

  constructor(
    sessionStore: SessionStore,
    router: MessageRouter,
    logger: ServerLogger,
    maxFrameBytes: number = MAX_FRAME_BYTES,
    mediaAssets: MediaAssetStore | null = null,
  ) {
    this.sessionStore = sessionStore;
    this.router = router;
    this.logger = logger;
    this.maxFrameBytes = maxFrameBytes;
    this.mediaAssets = mediaAssets;
  }

  public setOnDisconnect(handler: ((clientId: string) => void) | null): void {
    this.onDisconnectHandler = handler;
  }

  public getBoundPort(): number | null {
    const address = this.httpServer?.address() ?? this.wss?.address();
    if (address && typeof address === "object" && "port" in address) {
      return address.port;
    }
    return null;
  }

  public listen(port: number, host = "0.0.0.0"): Promise<void> {
    if (this.wss || this.httpServer) {
      return Promise.reject(new Error("SocketGateway zaten dinliyor."));
    }

    return new Promise((resolve, reject) => {
      const httpServer = createHttpServer((req, res) => {
        void this.handleHttpRequest(req, res);
      });
      const wss = new WebSocketServer({
        server: httpServer,
        maxPayload: this.maxFrameBytes,
      });

      this.httpServer = httpServer;
      this.wss = wss;

      const onStartupError = (err: Error) => {
        if (this.httpServer === httpServer) {
          this.httpServer = null;
          this.wss = null;
        }
        wss.close();
        reject(err);
      };

      httpServer.once("error", onStartupError);
      httpServer.once("listening", () => {
        httpServer.off("error", onStartupError);
        httpServer.on("error", (err) => {
          this.logger.logError("gateway:http", err);
        });
        wss.on("error", (err) => {
          this.logger.logError("gateway", err);
        });
        resolve();
      });

      wss.on("connection", (socket, req) => {
        this.handleConnection(socket, req);
      });

      httpServer.listen(port, host);
    });
  }

  public close(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.wss && !this.httpServer) {
        resolve();
        return;
      }
      const wsServer = this.wss;
      const httpServer = this.httpServer;
      this.wss = null;
      this.httpServer = null;
      this.messageQueues.clear();

      if (wsServer) {
        for (const client of wsServer.clients) {
          client.terminate();
        }
        wsServer.close();
      }

      if (!httpServer) {
        resolve();
        return;
      }

      httpServer.closeAllConnections?.();
      httpServer.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  }

  private async handleHttpRequest(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

    const method = (req.method ?? "GET").toUpperCase();
    let pathname: string;
    try {
      pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    } catch {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Geçersiz istek yolu." }));
      return;
    }

    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      });
      res.end();
      return;
    }

    if (!this.mediaAssets) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    if (method === "GET" || method === "HEAD") {
      const asset = this.mediaAssets.getByPath(pathname);
      if (!asset) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": asset.contentType,
        "Content-Length": String(asset.bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      if (method === "HEAD") {
        res.end();
      } else {
        res.end(asset.bytes);
      }
      return;
    }

    if (
      method === "POST" &&
      (pathname === "/avatars" || pathname === "/banners")
    ) {
      const kind: MediaAssetKind =
        pathname === "/avatars" ? "avatars" : "banners";
      const maxBytes = this.mediaAssets.getMaxBytes(kind);
      const declaredLength = Number(req.headers["content-length"]);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        res.writeHead(413, {
          "Content-Type": "application/json; charset=utf-8",
        });
        res.end(
          JSON.stringify({
            error: `Görsel boyutu üst sınırı (${maxBytes} bayt) aşıyor.`,
          }),
        );
        return;
      }

      try {
        const body = await readLimitedBody(req, maxBytes);
        const stored = await this.mediaAssets.storeBytes(kind, body);
        res.writeHead(201, {
          "Content-Type": "application/json; charset=utf-8",
        });
        res.end(
          JSON.stringify({
            url: stored.url,
            contentType: stored.contentType,
            sizeBytes: stored.bytes.byteLength,
          }),
        );
      } catch (error) {
        if (error instanceof MediaAssetError) {
          const status = error.code === "TOO_LARGE" ? 413 : 400;
          res.writeHead(status, {
            "Content-Type": "application/json; charset=utf-8",
          });
          res.end(JSON.stringify({ error: error.message }));
          return;
        }
        this.logger.logError("gateway:media-upload", error);
        res.writeHead(500, {
          "Content-Type": "application/json; charset=utf-8",
        });
        res.end(JSON.stringify({ error: "Görsel yüklenemedi." }));
      }
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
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
