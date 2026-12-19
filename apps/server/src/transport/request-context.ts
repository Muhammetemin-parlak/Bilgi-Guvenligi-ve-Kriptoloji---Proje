import type { ErrorCode } from "@kripto/protocol";
import type { WebSocket } from "ws";
import type { Session } from "../store/session.ts";
import type { PacketSender } from "./packet-sender.ts";

export class RequestContext {
  public readonly clientId: string;
  public readonly socket: WebSocket;
  public readonly session: Session;
  public readonly reqId: string;
  private readonly sender: PacketSender;

  constructor(params: {
    clientId: string;
    socket: WebSocket;
    session: Session;
    reqId: string;
    sender: PacketSender;
  }) {
    this.clientId = params.clientId;
    this.socket = params.socket;
    this.session = params.session;
    this.reqId = params.reqId;
    this.sender = params.sender;
  }

  /** Sends a success (`ok: true`) response envelope to the requesting socket. */
  public replyOk(data?: unknown): void {
    this.sender.sendRes(this.socket, this.reqId, true, data);
  }

  /** Sends a protocol error (`ok: false`) response envelope to the requesting socket. */
  public replyError(code: ErrorCode, message: string): void {
    this.sender.sendRes(this.socket, this.reqId, false, undefined, {
      code,
      message,
    });
  }

  /** Sends a push notification envelope to the target socket. */
  public push(targetSocket: WebSocket, type: string, data: unknown): void {
    this.sender.sendPush(targetSocket, type, data);
  }
}
