import { msgAckSchema, msgSendSchema } from "@kripto/protocol";
import type { MessageSendPayload, MsgAckPayload } from "@kripto/protocol";
import { RelayError } from "../core/relay-engine.ts";
import type { RelayEngine } from "../core/relay-engine.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { RequestContext } from "../transport/request-context.ts";

/** `message.ack` docs/protocol.md'de yok; diyagramdaki handleAck/relayAck için bu ad seçildi. */
export const MESSAGE_ROUTES = {
  send: "message.send",
  ack: "message.ack",
} as const;

/**
 * Metin mesajı denetleyicisi (sınıf diyagramındaki `MessageController`).
 * Asıl işi `RelayEngine` yapar; burada yalnızca RelayError -> protokol hata kodu çevirisi vardır.
 */
export class MessageController {
  private readonly relayEngine: RelayEngine;

  constructor(deps: { relayEngine: RelayEngine }) {
    this.relayEngine = deps.relayEngine;
  }

  /** İki rotayı router'a kaydeder. ServerApp.registerRoutes() içinden tek satırla çağrılır. */
  public register(router: MessageRouter): void {
    router.register(MESSAGE_ROUTES.send, msgSendSchema, (ctx, data) => this.handleSend(ctx, data));
    router.register(MESSAGE_ROUTES.ack, msgAckSchema, (ctx, data) => this.handleAck(ctx, data));
  }

  public async handleSend(ctx: RequestContext, data: MessageSendPayload): Promise<void> {
    try {
      const deliveredTo = await this.relayEngine.relayText(ctx.session, {
        messageId: data.messageId,
        roomId: data.roomId,
        to: data.to,
        mode: data.mode,
        aesEngine: data.aesEngine,
        iv: data.iv,
        payload: data.payload,
      });
      ctx.replyOk({ messageId: data.messageId, deliveredTo });
    } catch (error) {
      if (error instanceof RelayError) {
        ctx.replyError(error.code, error.message);
        return;
      }
      throw error; // beklenmeyen hatayı router yakalayıp loglar
    }
  }

  public async handleAck(ctx: RequestContext, data: MsgAckPayload): Promise<void> {
    if (data.to === undefined) {
      ctx.replyError("INVALID_PAYLOAD", "message.ack için `to` (mesajın asıl göndericisi) gereklidir.");
      return;
    }
    try {
      await this.relayEngine.relayAck(ctx.session, data.to, data.messageId);
      ctx.replyOk({ messageId: data.messageId });
    } catch (error) {
      if (error instanceof RelayError) {
        ctx.replyError(error.code, error.message);
        return;
      }
      throw error;
    }
  }
}
