import type { WebSocket } from "ws";

export type SecurityMode = "UNSECURE" | "SECURE";

export type KeyExchangeMethod =
  | "NONE"
  | "RSA_2048"
  | "DH_2048"
  | "ECDH"
  | "KYBER_768";

export class Session {
  public readonly clientId: string;
  public socket: WebSocket;
  public mode: SecurityMode;
  public kxMethod: KeyExchangeMethod;
  public aesKey: Uint8Array | null;
  public pendingKxState: unknown;
  public readonly connectedAt: Date;

  constructor(clientId: string, socket: WebSocket) {
    this.clientId = clientId;
    this.socket = socket;
    this.mode = "UNSECURE";
    this.kxMethod = "NONE";
    this.aesKey = null;
    this.pendingKxState = null;
    this.connectedAt = new Date();
  }

  /**
   * İstemcinin mesaj veya dosya gönderip almaya hazır olup olmadığını döner.
   * SECURE modda 16 baytlık AES-128 anahtarı kurulmuş olmalıdır.
   */
  public isReady(): boolean {
    if (this.mode === "UNSECURE") {
      return true;
    }
    return this.aesKey !== null && this.aesKey.byteLength === 16;
  }

  /**
   * Oturum sonlanırken veya anahtar yenilenirken bellekteki AES anahtarını sıfırlar.
   */
  public clearKey(): void {
    if (this.aesKey) {
      this.aesKey.fill(0);
      this.aesKey = null;
    }
    this.pendingKxState = null;
  }
}