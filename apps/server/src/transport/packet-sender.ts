import type { WebSocket } from "ws";

export interface PacketError {
  code: string;
  message: string;
  retryable?: boolean;
}

/**
 * WebSocket üzerinden standart Envelope (res / push) gönderimi için soyut sözleşme.
 * SocketGateway tarafından implemente edilir.
 */
export interface PacketSender {
  sendRes(
    socket: WebSocket,
    re: string,
    ok: boolean,
    data?: unknown,
    error?: PacketError
  ): void;

  sendPush(socket: WebSocket, type: string, data: unknown): void;
}