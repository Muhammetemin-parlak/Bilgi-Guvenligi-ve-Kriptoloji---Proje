import {
  messageAckPayloadSchema,
  messageSendPayloadSchema,
} from "@kripto/protocol";
import type { MessageAckPayload, MessageSendPayload } from "@kripto/protocol";
import { RelayError } from "../core/errors.ts";
import type { RelayEngine } from "../core/relay-engine.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { RequestContext } from "../transport/request-context.ts";

export const MESSAGE_ROUTES = {
  send: "message.send",
  ack: "message.ack",
} as const;

/**
 * Text messaging controller delegating relay work to `RelayEngine`.
 * `RelayError` exceptions are translated centrally in `MessageRouter.dispatch`.
 */
export class MessageController {
  private readonly relayEngine: RelayEngine;

  constructor(deps: { relayEngine: RelayEngine }) {
    this.relayEngine = deps.relayEngine;
  }

  public register(router: MessageRouter): void {
    router.register(MESSAGE_ROUTES.send, messageSendPayloadSchema, (ctx, data) =>
      this.handleSend(ctx, data),
    );
    router.register(MESSAGE_ROUTES.ack, messageAckPayloadSchema, (ctx, data) =>
      this.handleAck(ctx, data),
    );
  }

  public async handleSend(
    ctx: RequestContext,
    data: MessageSendPayload,
  ): Promise<void> {
    const deliveredTo = await this.relayEngine.relayText(ctx.session, {
      messageId: data.messageId,
      roomId: data.roomId,
      to: data.to,
      mode: data.mode,
      aesEngine: data.aesEngine,
      nonce: data.nonce,
      seq: data.seq,
      payload: data.payload,
    });
    ctx.replyOk({ messageId: data.messageId, deliveredTo });
  }

  public async handleAck(
    ctx: RequestContext,
    data: MessageAckPayload,
  ): Promise<void> {
    if (data.to === undefined) {
      throw new RelayError(
        "INVALID_PAYLOAD",
        "message.ack için `to` (mesajın asıl göndericisi) gereklidir.",
      );
    }
    await this.relayEngine.relayAck(ctx.session, data.to, data.messageId);
    ctx.replyOk({ messageId: data.messageId });
  }
}
