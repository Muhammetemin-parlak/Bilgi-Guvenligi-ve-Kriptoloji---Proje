import type { ErrorCode } from "@kripto/protocol";
import type { WebSocket } from "ws";

export interface PacketError {
  code: ErrorCode;
  message: string;
}

/**
 * Abstract contract for sending standard protocol envelopes (`res` / `push`) over WebSocket.
 * Implemented by `SocketGateway`.
 */
export interface PacketSender {
  sendRes(
    socket: WebSocket,
    re: string,
    ok: boolean,
    data?: unknown,
    error?: PacketError,
  ): void;

  sendPush(socket: WebSocket, type: string, data: unknown): void;
}
