import type { WebSocket } from "ws";
import type { KeyExchangeMethod, SecurityMode } from "@kripto/protocol";

export class Session {
  public readonly clientId: string;
  public name: string;
  public avatarUrl: string;
  public socket: WebSocket;
  public mode: SecurityMode;
  public kxMethod: KeyExchangeMethod | null;
  public aesKey: Uint8Array | null;
  public pendingKxState: unknown;
  public readonly connectedAt: Date;

  constructor(clientId: string, name: string, socket: WebSocket) {
    this.clientId = clientId;
    this.name = name || clientId;
    this.avatarUrl = "";
    this.socket = socket;
    this.mode = "INSECURE";
    this.kxMethod = null;
    this.aesKey = null;
    this.pendingKxState = null;
    this.connectedAt = new Date();
  }

  /**
   * İstemcinin mesaj veya dosya gönderip almaya hazır olup olmadığını döner.
   * SECURE modda 16 baytlık AES-128 anahtarı kurulmuş olmalıdır.
   */
  public isReady(): boolean {
    if (this.mode === "INSECURE") {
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