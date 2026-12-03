import type { WebSocket } from "ws";
import type { KeyExchangeMethod, SecurityMode } from "@kripto/protocol";
import { Session } from "./session.ts";

export interface ClientSummary {
  clientId: string;
  name: string;
  secure: boolean;
  method: KeyExchangeMethod | null;
}

export class SessionStore {
  private readonly sessions = new Map<string, Session>();

  /**
   * Yeni istemci oturumu ekler; aynı clientId zaten varsa eski anahtarı temizleyip günceller.
   */
  public upsert(clientId: string, name: string, socket: WebSocket): Session {
    const existing = this.sessions.get(clientId);
    if (existing) {
      existing.clearKey();
    }
    const session = new Session(clientId, name, socket);
    this.sessions.set(clientId, session);
    return session;
  }

  public get(clientId: string): Session | undefined {
    return this.sessions.get(clientId);
  }

  public getAll(): Session[] {
    return Array.from(this.sessions.values());
  }

  public getOtherClients(excludeClientId: string): Session[] {
    const result: Session[] = [];
    for (const session of this.sessions.values()) {
      if (session.clientId !== excludeClientId) {
        result.push(session);
      }
    }
    return result;
  }

  public setSecurityContext(
    clientId: string,
    mode: SecurityMode,
    method: KeyExchangeMethod | null,
    aesKey: Uint8Array | null
  ): void {
    const session = this.sessions.get(clientId);
    if (!session) {
      return;
    }
    session.clearKey();
    session.mode = mode;
    session.kxMethod = method;
    session.aesKey = aesKey;
  }

  /**
   * Yeniden bağlanma (reconnect) yarış durumunu önler:
   * Sadece kapanan soket hâlâ aktif oturumdaki soketle aynıysa oturumu siler.
   */
  public removeIfMatch(clientId: string, closingSocket: WebSocket): boolean {
    const existing = this.sessions.get(clientId);
    if (!existing || existing.socket !== closingSocket) {
      return false;
    }
    existing.clearKey();
    this.sessions.delete(clientId);
    return true;
  }

  /**
   * `clients.list` push bildirimi için özet liste üretir.
   */
  public getClientSummaries(): ClientSummary[] {
    return this.getAll().map((s) => ({
      clientId: s.clientId,
      name: s.name,
      secure: s.mode === "SECURE" && s.isReady(),
      method: s.kxMethod,
    }));
  }
}