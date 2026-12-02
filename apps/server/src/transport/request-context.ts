import type { WebSocket } from "ws";
import type { Session } from "../store/session";
import type { PacketSender } from "./packet-sender";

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

  /**
   * İsteği gönderen istemciye başarılı (ok: true) yanıt (res) döner.
   */
  public replyOk(data?: unknown): void {
    this.sender.sendRes(this.socket, this.reqId, true, data);
  }

  /**
   * İsteği gönderen istemciye standart hata (ok: false) yanıtı (res) döner.
   */
  public replyError(code: string, message: string, retryable = false): void {
    this.sender.sendRes(this.socket, this.reqId, false, undefined, {
      code,
      message,
      retryable,
    });
  }

  /**
   * Hedef sokete (örneğin diğer istemciye) anlık bildirim (push) gönderir.
   */
  public push(targetSocket: WebSocket, type: string, data: unknown): void {
    this.sender.sendPush(targetSocket, type, data);
  }
}