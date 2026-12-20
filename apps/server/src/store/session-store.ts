import type {
  ClientSummary,
  KeyExchangeMethod,
  SecurityMode,
} from "@kripto/protocol";
import type { WebSocket } from "ws";
import { Session } from "./session.ts";

export type { ClientSummary };

export class SessionStore {
  private readonly sessions = new Map<string, Session>();

  /**
   * Inserts a new client session; if the `clientId` already exists, clears its
   * old key material before replacing the active session.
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
    aesKey: Uint8Array | null,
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
   * Prevents reconnect race conditions: removes the session only if the closing
   * socket still matches the active session's socket.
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

  /** Builds the `clients.list` push summary payload using the shared protocol schema type. */
  public getClientSummaries(): ClientSummary[] {
    return this.getAll().map((s) => ({
      clientId: s.clientId,
      name: s.name,
      ...(s.avatarUrl ? { avatarUrl: s.avatarUrl } : {}),
      secure: s.mode === "SECURE" && s.isReady(),
      method: s.kxMethod,
      ...(s.publicKeyBase64 ? { publicKeyBase64: s.publicKeyBase64 } : {}),
    }));
  }
}
