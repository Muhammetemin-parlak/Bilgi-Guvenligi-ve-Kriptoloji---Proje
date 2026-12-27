import { AES_KEY_LENGTH_BYTES } from "@kripto/crypto";
import type { KeyExchangeMethod, SecurityMode } from "@kripto/protocol";
import type { WebSocket } from "ws";

const WS_OPEN = 1;

/** Ephemeral server-side handshake state retained between round 1 and round 2 (RSA/Kyber). */
export interface PendingKxState {
  method: KeyExchangeMethod;
  state: unknown;
  keyGenMs: number;
  serverPublicKeyBytes: number;
  serverPublicKeyBase64: string;
  clientNonce: string;
  serverNonce: string;
}

export class Session {
  public readonly clientId: string;
  public name: string;
  public avatarUrl: string;
  public publicKeyBase64: string | null;
  public socket: WebSocket;
  public mode: SecurityMode;
  public kxMethod: KeyExchangeMethod | null;
  public aesKey: Uint8Array | null;
  public sendSeq: number;
  public recvSeq: number;
  /** Tracks received 12-byte GCM nonces under the active session key to prevent nonce reuse. */
  public readonly seenRecvNonces = new Set<string>();
  public pendingKxState: PendingKxState | null;
  public readonly connectedAt: Date;
  private sendQueue: Promise<void> = Promise.resolve();

  constructor(clientId: string, name: string, socket: WebSocket) {
    this.clientId = clientId;
    this.name = name || clientId;
    this.avatarUrl = "";
    this.publicKeyBase64 = null;
    this.socket = socket;
    this.mode = "INSECURE";
    this.kxMethod = null;
    this.aesKey = null;
    this.sendSeq = 0;
    this.recvSeq = 0;
    this.pendingKxState = null;
    this.connectedAt = new Date();
  }

  /** Serializes outbound async encryption and wire send operations so `sendSeq` stays strictly ordered. */
  public enqueueSend<T>(task: () => Promise<T>): Promise<T> {
    const result = this.sendQueue.then(task, task);
    this.sendQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** Returns whether the underlying WebSocket connection is currently open. */
  public isOpen(): boolean {
    return this.socket.readyState === WS_OPEN;
  }

  /** Returns whether a valid 16-byte AES-128 session key is installed. */
  public hasValidKey(): boolean {
    return this.aesKey !== null && this.aesKey.byteLength === AES_KEY_LENGTH_BYTES;
  }

  /**
   * Returns whether this session can send/receive traffic in its current mode.
   * SECURE mode requires a valid 16-byte AES-128 session key.
   */
  public isReady(): boolean {
    if (this.mode === "INSECURE") {
      return true;
    }
    return this.hasValidKey();
  }

  /** Zeroes and clears the in-memory AES key, resets directional seq counters, and clears pending handshake state. */
  public clearKey(): void {
    if (this.aesKey) {
      this.aesKey.fill(0);
      this.aesKey = null;
    }
    this.sendSeq = 0;
    this.recvSeq = 0;
    this.seenRecvNonces.clear();
    this.pendingKxState = null;
  }
}
