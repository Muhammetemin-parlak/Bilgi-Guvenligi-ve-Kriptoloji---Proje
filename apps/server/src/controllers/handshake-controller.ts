import type { KeyExchangeOrchestrator } from "@kripto/crypto";
import {
  handshakeCompletePayloadSchema,
  handshakeServerKeyPayloadSchema,
  setModeSchema,
} from "@kripto/protocol";
import type {
  HandshakeCompletePayload,
  HandshakeServerKeyPayload,
  KeyExchangeMethod,
  SetModePayload,
} from "@kripto/protocol";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { RequestContext } from "../transport/request-context.ts";

/** Rota adları. `session.set-mode` docs/protocol.md'de yok; router testlerindeki ad kullanıldı. */
export const HANDSHAKE_ROUTES = {
  setMode: "session.set-mode",
  serverKey: "handshake.server-key",
  complete: "handshake.complete",
} as const;

/** RSA / Kyber 1. turunda sunucunun oturumda sakladığı gizli durum (ağa asla gitmez). */
interface PendingServerKey {
  method: KeyExchangeMethod;
  state: unknown;
  keyGenMs: number;
  serverPublicKeyBytes: number;
}

function isPendingServerKey(value: unknown): value is PendingServerKey {
  return (
    typeof value === "object" &&
    value !== null &&
    "method" in value &&
    "state" in value &&
    "keyGenMs" in value &&
    "serverPublicKeyBytes" in value
  );
}

/** Sıkı Base64 çözümü (RFC 4648, `=` dolgulu). Geçersizse null döner. */
function decodeBase64(value: string): Uint8Array | null {
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    return null;
  }
  return new Uint8Array(Buffer.from(value, "base64"));
}

function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export interface HandshakeControllerDeps {
  sessionStore: SessionStore;
  kxOrchestrator: KeyExchangeOrchestrator;
  logger: ServerLogger;
  onSecurityChanged?: (clientId: string) => void;
}

/**
 * Anahtar değişimi (el sıkışma) denetleyicisi — sınıf diyagramındaki `HandshakeController`.
 *
 * RSA-2048 ve KYBER-768 (2 tur):  handshake.server-key  ->  handshake.complete
 * ECDH ve DH-2048 (1 tur):        handshake.complete
 *
 * Başarılı olunca 16 baytlık AES anahtarı `Session.aesKey` içinde saklanır ve oturum SECURE olur.
 */
export class HandshakeController {
  private readonly sessionStore: SessionStore;
  private readonly kxOrchestrator: KeyExchangeOrchestrator;
  private readonly logger: ServerLogger;
  private readonly onSecurityChanged?: (clientId: string) => void;

  constructor(deps: HandshakeControllerDeps) {
    this.sessionStore = deps.sessionStore;
    this.kxOrchestrator = deps.kxOrchestrator;
    this.logger = deps.logger;
    this.onSecurityChanged = deps.onSecurityChanged;
  }

  /** Üç rotayı router'a kaydeder. ServerApp.registerRoutes() içinden tek satırla çağrılır. */
  public register(router: MessageRouter): void {
    router.register(HANDSHAKE_ROUTES.setMode, setModeSchema, (ctx, data) =>
      this.handleSetMode(ctx, data)
    );
    router.register(HANDSHAKE_ROUTES.serverKey, handshakeServerKeyPayloadSchema, (ctx, data) =>
      this.handleServerInit(ctx, data)
    );
    router.register(HANDSHAKE_ROUTES.complete, handshakeCompletePayloadSchema, (ctx, data) =>
      this.handleKeyExchange(ctx, data)
    );
  }

  /**
   * Güvenlik modunu seçer. Mod değişince eski anahtar silinir.
   * SECURE seçildiğinde anahtar değişimi tamamlanana kadar oturum "hazır" değildir.
   */
  public handleSetMode(ctx: RequestContext, data: SetModePayload): void {
    this.sessionStore.setSecurityContext(ctx.clientId, data.mode, null, null);
    if (data.mode === "INSECURE") {
      this.onSecurityChanged?.(ctx.clientId);
    }
    ctx.replyOk({ mode: data.mode });
  }

  /** 1. tur (yalnızca RSA-2048 ve KYBER-768): sunucu açık anahtarını üretip istemciye gönderir. */
  public async handleServerInit(
    ctx: RequestContext,
    data: HandshakeServerKeyPayload
  ): Promise<void> {
    const method = data.method;
    if (!this.kxOrchestrator.requiresServerKeyRound(method)) {
      ctx.replyError("INVALID_PAYLOAD", `${method} için sunucu açık anahtarı turu yoktur.`);
      return;
    }

    const started = performance.now();
    const init = await this.kxOrchestrator.initServer(method);
    const keyGenMs = performance.now() - started;

    const pending: PendingServerKey = {
      method,
      state: init.state,
      keyGenMs,
      serverPublicKeyBytes: init.serverPublicKey.length,
    };
    ctx.session.pendingKxState = pending;

    ctx.replyOk({
      method,
      serverPublicKey: encodeBase64(init.serverPublicKey),
      keyGenMs,
    });
  }

  /** Son tur (4 yöntem): istemci verisini işler, AES anahtarını türetir ve oturuma kaydeder. */
  public async handleKeyExchange(
    ctx: RequestContext,
    data: HandshakeCompletePayload
  ): Promise<void> {
    const method = data.method;

    const clientPayload = decodeBase64(data.clientPayload);
    if (clientPayload === null) {
      ctx.replyError("INVALID_PAYLOAD", "clientPayload geçerli bir Base64 değil.");
      return;
    }

    let state: unknown;
    let keyGenMs: number;
    let serverPayload: Uint8Array | null = null;
    let serverPublicKeyBytes: number;

    try {
      if (this.kxOrchestrator.requiresServerKeyRound(method)) {
        // RSA / Kyber: 1. turda saklanan gizli durum gerekir.
        const pending = ctx.session.pendingKxState;
        if (!isPendingServerKey(pending) || pending.method !== method) {
          ctx.replyError(
            "HANDSHAKE_REQUIRED",
            `${method} için önce ${HANDSHAKE_ROUTES.serverKey} isteği gönderilmelidir.`
          );
          return;
        }
        state = pending.state;
        keyGenMs = pending.keyGenMs;
        serverPublicKeyBytes = pending.serverPublicKeyBytes;
      } else {
        // ECDH / DH: sunucu kendi geçici anahtar çiftini şimdi üretir.
        const started = performance.now();
        const init = await this.kxOrchestrator.initServer(method);
        keyGenMs = performance.now() - started;
        state = init.state;
        serverPayload = init.serverPublicKey;
        serverPublicKeyBytes = init.serverPublicKey.length;
      }

      const started = performance.now();
      const rawSecret = await this.kxOrchestrator.completeServer(method, clientPayload, state);
      const aesKey = await this.kxOrchestrator.deriveAesKey(rawSecret, ctx.clientId, method);
      const exchangeMs = performance.now() - started;
      rawSecret.fill(0); // Ham sır artık gerekmiyor.

      // setSecurityContext eski anahtarı ve pendingKxState'i temizleyip yenisini kaydeder.
      this.sessionStore.setSecurityContext(ctx.clientId, "SECURE", method, aesKey);
      this.onSecurityChanged?.(ctx.clientId);

      const packetBytes = serverPublicKeyBytes + clientPayload.length;
      this.logger.logHandshake(ctx.clientId, method, keyGenMs, exchangeMs, packetBytes);

      ctx.replyOk({
        method,
        serverPayload: serverPayload === null ? null : encodeBase64(serverPayload),
        keyGenMs,
        exchangeMs,
        packetBytes,
      });
    } catch (error) {
      ctx.session.pendingKxState = null;
      this.logger.logError(HANDSHAKE_ROUTES.complete, error);
      ctx.replyError("INVALID_PAYLOAD", "El sıkışma verisi doğrulanamadı.");
    }
  }
}
