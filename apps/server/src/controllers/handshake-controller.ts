import {
  concatBytes,
  encodeBase64,
  HANDSHAKE_NONCE_LENGTH_BYTES,
  randomBytes,
} from "@kripto/crypto";
import type { KeyExchangeOrchestrator } from "@kripto/crypto";
import {
  buildHkdfInfo,
  decodeBase64Strict,
  handshakeCompletePayloadSchema,
  handshakeServerKeyPayloadSchema,
  setModeSchema,
} from "@kripto/protocol";
import type {
  HandshakeCompletePayload,
  HandshakeServerKeyPayload,
  SetModePayload,
} from "@kripto/protocol";
import type { ServerIdentity } from "../core/server-identity.ts";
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
  serverIdentity: ServerIdentity;
  logger: ServerLogger;
  onSecurityChanged?: (clientId: string) => void;
}

/**
 * Signed key-exchange handshake controller:
 * - RSA-2048 & KYBER-768 (2 rounds): `handshake.server-key` -> `handshake.complete`
 * - ECDH & DH-2048 (1 round): `handshake.complete`
 *
 * Returns the server's pinned-CA certificate, a fresh 32-byte serverNonce, and an
 * ECDSA P-256 signature over the canonical handshake transcript. Derives the 16-byte
 * AES-128-GCM key with HKDF-SHA256 using `salt = clientNonce || serverNonce` (64 bytes).
 */
export class HandshakeController {
  private readonly sessionStore: SessionStore;
  private readonly kxOrchestrator: KeyExchangeOrchestrator;
  private readonly serverIdentity: ServerIdentity;
  private readonly logger: ServerLogger;
  private readonly onSecurityChanged?: (clientId: string) => void;

  constructor(deps: HandshakeControllerDeps) {
    this.sessionStore = deps.sessionStore;
    this.kxOrchestrator = deps.kxOrchestrator;
    this.serverIdentity = deps.serverIdentity;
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
   * Selects session security mode and clears any prior session key and seq counters.
   * Replies first, then notifies peers only when public security state actually changed.
   */
  public handleSetMode(ctx: RequestContext, data: SetModePayload): void {
    const prevSecure = ctx.session.mode === "SECURE" && ctx.session.isReady();
    const prevMethod = ctx.session.kxMethod;
    this.sessionStore.setSecurityContext(ctx.clientId, data.mode, null, null);
    const nextSecure = ctx.session.mode === "SECURE" && ctx.session.isReady();
    const nextMethod = ctx.session.kxMethod;

    ctx.replyOk({ mode: data.mode });
    if (nextSecure !== prevSecure || nextMethod !== prevMethod) {
      this.onSecurityChanged?.(ctx.clientId);
    }
  }

  /** Round 1 (RSA-2048 / KYBER-768): returns ephemeral server key, fresh 32-byte serverNonce, and serverCert. */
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

    const clientNonceBytes = decodeBase64Strict(data.clientNonce);
    if (
      clientNonceBytes === null ||
      clientNonceBytes.byteLength !== HANDSHAKE_NONCE_LENGTH_BYTES
    ) {
      ctx.replyError(
        "INVALID_PAYLOAD",
        "clientNonce 32 baytlık geçerli Base64 olmalıdır.",
      );
      return;
    }

    const started = performance.now();
    const init = await this.kxOrchestrator.initServer(method);
    const keyGenMs = performance.now() - started;

    const serverPublicKeyBase64 = encodeBase64(init.serverPublicKey);
    const serverNonce = encodeBase64(randomBytes(HANDSHAKE_NONCE_LENGTH_BYTES));

    const pending: PendingKxState = {
      method,
      state: init.state,
      keyGenMs,
      serverPublicKeyBytes: init.serverPublicKey.length,
      serverPublicKeyBase64,
      clientNonce: data.clientNonce,
      serverNonce,
    };
    ctx.session.pendingKxState = pending;

    ctx.replyOk({
      method,
      serverPublicKey: serverPublicKeyBase64,
      keyGenMs,
      serverNonce,
      serverCert: this.serverIdentity.cert,
    });
  }

  /**
   * Final round (all 4 methods): verifies nonce consistency, derives the 16-byte AES-128-GCM key
   * with 64-byte nonce-salt HKDF-SHA256, signs the canonical transcript, and resets seq counters.
   */
  public async handleKeyExchange(
    ctx: RequestContext,
    data: HandshakeCompletePayload,
  ): Promise<void> {
    const method = data.method;

    const clientNonceBytes = decodeBase64Strict(data.clientNonce);
    if (
      clientNonceBytes === null ||
      clientNonceBytes.byteLength !== HANDSHAKE_NONCE_LENGTH_BYTES
    ) {
      ctx.replyError(
        "INVALID_PAYLOAD",
        "clientNonce 32 baytlık geçerli Base64 olmalıdır.",
      );
      return;
    }

    const clientPayload = decodeBase64Strict(data.clientPayload);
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
    let serverPublicKeyBase64: string;
    let serverNonce: string;

    if (this.kxOrchestrator.requiresServerKeyRound(method)) {
      const pending = ctx.session.pendingKxState;
      if (pending === null || pending.method !== method) {
        ctx.replyError(
          "HANDSHAKE_REQUIRED",
          `${method} için önce ${HANDSHAKE_ROUTES.serverKey} isteği gönderilmelidir.`,
        );
        return;
      }
      if (pending.clientNonce !== data.clientNonce) {
        ctx.session.pendingKxState = null;
        ctx.replyError(
          "INVALID_PAYLOAD",
          "handshake.complete clientNonce değeri ilk tur ile eşleşmiyor.",
        );
        return;
      }
      state = pending.state;
      keyGenMs = pending.keyGenMs;
      serverPublicKeyBytes = pending.serverPublicKeyBytes;
      serverPublicKeyBase64 = pending.serverPublicKeyBase64;
      serverNonce = pending.serverNonce;
    } else {
      const started = performance.now();
      const init = await this.kxOrchestrator.initServer(method);
      keyGenMs = performance.now() - started;
      state = init.state;
      serverPayload = init.serverPublicKey;
      serverPublicKeyBytes = init.serverPublicKey.length;
      serverPublicKeyBase64 = encodeBase64(init.serverPublicKey);
      serverNonce = encodeBase64(randomBytes(HANDSHAKE_NONCE_LENGTH_BYTES));
    }

    const serverNonceBytes = decodeBase64Strict(serverNonce);
    if (
      serverNonceBytes === null ||
      serverNonceBytes.byteLength !== HANDSHAKE_NONCE_LENGTH_BYTES
    ) {
      throw new Error("Sunucu nonce üretimi geçersiz.");
    }

    const started = performance.now();
    let rawSecret: Uint8Array;
    try {
      rawSecret = await this.kxOrchestrator.completeServer(
        method,
        clientPayload,
        state,
      );
    } catch (error) {
      ctx.session.pendingKxState = null;
      this.logger.logError(HANDSHAKE_ROUTES.complete, error);
      ctx.replyError("INVALID_PAYLOAD", "El sıkışma verisi doğrulanamadı.");
      return;
    }

    const salt = concatBytes(clientNonceBytes, serverNonceBytes);
    const info = buildHkdfInfo(method, ctx.clientId);
    let aesKey: Uint8Array;
    try {
      aesKey = await this.kxOrchestrator.deriveAesKey(rawSecret, salt, info);
    } finally {
      rawSecret.fill(0);
    }

    const transcriptSignature = await this.serverIdentity.signTranscript({
      method,
      clientId: ctx.clientId,
      clientNonce: data.clientNonce,
      serverNonce,
      serverPublicKeyBase64,
      clientPayloadBase64: data.clientPayload,
      serverCertSignatureBase64: this.serverIdentity.cert.signatureBase64,
    });
    const exchangeMs = performance.now() - started;

    const prevSecure = ctx.session.mode === "SECURE" && ctx.session.isReady();
    const prevMethod = ctx.session.kxMethod;

    // Installs the new AES-128-GCM key and resets sendSeq/recvSeq to 0.
    this.sessionStore.setSecurityContext(
      ctx.clientId,
      "SECURE",
      method,
      aesKey,
    );
    const nextSecure = ctx.session.mode === "SECURE" && ctx.session.isReady();
    const nextMethod = ctx.session.kxMethod;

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
      serverNonce,
      serverCert: this.serverIdentity.cert,
      transcriptSignature,
    });

    if (nextSecure !== prevSecure || nextMethod !== prevMethod) {
      this.onSecurityChanged?.(ctx.clientId);
    }
  }
}
