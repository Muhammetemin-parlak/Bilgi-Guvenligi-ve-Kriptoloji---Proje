import { MAX_FRAME_BYTES, parseRequest } from "@kripto/protocol";
import type { WebSocket } from "ws";
import type { ZodType } from "zod";
import { RelayError } from "../core/errors.ts";
import type { ServerLogger } from "../core/server-logger.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import { RequestContext } from "../transport/request-context.ts";

export type RouteHandler<TData = unknown> = (
  ctx: RequestContext,
  data: TData,
) => Promise<void> | void;

interface RouteEntry {
  schema: ZodType<unknown>;
  handler: RouteHandler<unknown>;
}

export class MessageRouter {
  private readonly maxFrameBytes: number;
  private readonly sessionStore: SessionStore;
  private readonly logger: ServerLogger;
  private readonly routes = new Map<string, RouteEntry>();

  constructor(
    sessionStore: SessionStore,
    logger: ServerLogger,
    maxFrameBytes = MAX_FRAME_BYTES,
  ) {
    this.sessionStore = sessionStore;
    this.logger = logger;
    this.maxFrameBytes = maxFrameBytes;
  }

  public register<TData>(
    type: string,
    schema: ZodType<TData>,
    handler: RouteHandler<TData>,
  ): void {
    this.routes.set(type, {
      schema,
      handler: handler as RouteHandler<unknown>,
    });
  }

  public async dispatch(
    socket: WebSocket,
    clientId: string,
    raw: Buffer,
    sender: PacketSender,
  ): Promise<void> {
    const parsed = parseRequest(raw, this.maxFrameBytes);
    if (!parsed.ok) {
      sender.sendRes(socket, "", false, undefined, {
        code: parsed.code,
        message: parsed.message,
      });
      return;
    }

    const { id: reqId, type, data } = parsed.envelope;
    const session = this.sessionStore.get(clientId);
    if (!session || session.socket !== socket) {
      sender.sendRes(socket, reqId, false, undefined, {
        code: "BAD_FRAME",
        message: "Aktif oturum bulunamadı.",
      });
      return;
    }

    const ctx = new RequestContext({
      clientId,
      socket,
      session,
      reqId,
      sender,
    });

    const route = this.routes.get(type);
    if (!route) {
      ctx.replyError("UNKNOWN_TYPE", `Tanımsız komut tipi: ${type}`);
      return;
    }

    const validated = route.schema.safeParse(data);
    if (!validated.success) {
      ctx.replyError(
        "INVALID_PAYLOAD",
        "İstek verisi (data) şema doğrulamasından geçemedi.",
      );
      return;
    }

    try {
      await route.handler(ctx, validated.data);
    } catch (error) {
      if (error instanceof RelayError) {
        ctx.replyError(error.code, error.message);
        return;
      }
      this.logger.logError(`route:${type}`, error);
      ctx.replyError(
        "BAD_FRAME",
        "Sunucu isteği işlerken beklenmeyen bir hata oluştu.",
      );
    }
  }
}
