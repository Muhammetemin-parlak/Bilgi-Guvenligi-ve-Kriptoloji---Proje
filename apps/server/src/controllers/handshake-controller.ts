import type { KeyExchangeOrchestrator } from "@kripto/crypto";
import {
  handshakeCompletePayloadSchema,
  handshakeServerKeyPayloadSchema,
  setModeSchema,
} from "@kripto/protocol";
import type {
  HandshakeCompletePayload,
  HandshakeServerKeyPayload,
  SetModePayload,
} from "@kripto/protocol";
import { decodeBase64, encodeBase64 } from "../core/base64.ts";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { PendingKxState } from "../store/session.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { RequestContext } from "../transport/request-context.ts";

export const HANDSHAKE_ROUTES = {
  setMode: "session.set-mode",
  serverKey: "handshake.server-key",
  complete: "handshake.complete",
} as const;

export interface HandshakeControllerDeps {
  sessionStore: SessionStore;
  kxOrchestrator: KeyExchangeOrchestrator;
  logger: ServerLogger;
  onSecurityChanged?: (clientId: string) => void;
}

/**
 * Key-exchange handshake controller:
 * - RSA-2048 & KYBER-768 (2 rounds): `handshake.server-key` -> `handshake.complete`
 * - ECDH & DH-2048 (1 round): `handshake.complete`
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

  public register(router: MessageRouter): void {
    router.register(HANDSHAKE_ROUTES.setMode, setModeSchema, (ctx, data) =>
      this.handleSetMode(ctx, data),
    );
    router.register(
      HANDSHAKE_ROUTES.serverKey,
      handshakeServerKeyPayloadSchema,
      (ctx, data) => this.handleServerInit(ctx, data),
    );
    router.register(
      HANDSHAKE_ROUTES.complete,
      handshakeCompletePayloadSchema,
      (ctx, data) => this.handleKeyExchange(ctx, data),
    );
  }

  /**
   * Selects session security mode and clears any prior session key.
   * Notifies listeners on both INSECURE and SECURE resets so peers observe updated readiness.
   */
  public handleSetMode(ctx: RequestContext, data: SetModePayload): void {
    this.sessionStore.setSecurityContext(ctx.clientId, data.mode, null, null);
    this.onSecurityChanged?.(ctx.clientId);
    ctx.replyOk({ mode: data.mode });
  }

  /** Round 1 (RSA-2048 / KYBER-768): generates and returns the server's ephemeral public key. */
  public async handleServerInit(
    ctx: RequestContext,
    data: HandshakeServerKeyPayload,
  ): Promise<void> {
    const method = data.method;
    if (!this.kxOrchestrator.requiresServerKeyRound(method)) {
      ctx.replyError(
        "INVALID_PAYLOAD",
        `${method} için sunucu açık anahtarı turu yoktur.`,
      );
      return;
    }

    const started = performance.now();
    const init = await this.kxOrchestrator.initServer(method);
    const keyGenMs = performance.now() - started;

    const pending: PendingKxState = {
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

  /** Final round (all 4 methods): derives the 16-byte AES-128 key and installs it on the session. */
  public async handleKeyExchange(
    ctx: RequestContext,
    data: HandshakeCompletePayload,
  ): Promise<void> {
    const method = data.method;

    const clientPayload = decodeBase64(data.clientPayload);
    if (clientPayload === null) {
      ctx.replyError(
        "INVALID_PAYLOAD",
        "clientPayload geçerli bir Base64 değil.",
      );
      return;
    }

    let state: unknown;
    let keyGenMs: number;
    let serverPayload: Uint8Array | null = null;
    let serverPublicKeyBytes: number;

    try {
      if (this.kxOrchestrator.requiresServerKeyRound(method)) {
        const pending = ctx.session.pendingKxState;
        if (pending === null || pending.method !== method) {
          ctx.replyError(
            "HANDSHAKE_REQUIRED",
            `${method} için önce ${HANDSHAKE_ROUTES.serverKey} isteği gönderilmelidir.`,
          );
          return;
        }
        state = pending.state;
        keyGenMs = pending.keyGenMs;
        serverPublicKeyBytes = pending.serverPublicKeyBytes;
      } else {
        const started = performance.now();
        const init = await this.kxOrchestrator.initServer(method);
        keyGenMs = performance.now() - started;
        state = init.state;
        serverPayload = init.serverPublicKey;
        serverPublicKeyBytes = init.serverPublicKey.length;
      }

      const started = performance.now();
      const rawSecret = await this.kxOrchestrator.completeServer(
        method,
        clientPayload,
        state,
      );
      let aesKey: Uint8Array;
      try {
        aesKey = await this.kxOrchestrator.deriveAesKey(
          rawSecret,
          ctx.clientId,
          method,
        );
      } finally {
        rawSecret.fill(0);
      }
      const exchangeMs = performance.now() - started;

      this.sessionStore.setSecurityContext(
        ctx.clientId,
        "SECURE",
        method,
        aesKey,
      );
      this.onSecurityChanged?.(ctx.clientId);

      const packetBytes = serverPublicKeyBytes + clientPayload.length;
      this.logger.logHandshake(
        ctx.clientId,
        method,
        keyGenMs,
        exchangeMs,
        packetBytes,
      );

      ctx.replyOk({
        method,
        serverPayload:
          serverPayload === null ? null : encodeBase64(serverPayload),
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
