import { KeyExchangeOrchestrator } from "@kripto/crypto";
import type { AeadCipher } from "../core/gcm-cipher.ts";
import { WebCryptoGcmCipher } from "../core/gcm-cipher.ts";
import { RelayEngine } from "../core/relay-engine.ts";
import type { ServerIdentity } from "../core/server-identity.ts";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { FileStorageService } from "../store/file-storage-service.ts";
import type { RoomStore } from "../store/room-store.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import { FileController } from "./file-controller.ts";
import { HandshakeController } from "./handshake-controller.ts";
import { MessageController } from "./message-controller.ts";

export interface CryptoRoutesDeps {
  router: MessageRouter;
  sessionStore: SessionStore;
  fileStorage: FileStorageService;
  sender: PacketSender;
  logger: ServerLogger;
  serverIdentity: ServerIdentity;
  roomStore?: RoomStore;
  onSecurityChanged?: (clientId: string) => void;
  /** Defaults to WebCrypto-backed AES-128-GCM when omitted. */
  cipherEngine?: AeadCipher;
  kxOrchestrator?: KeyExchangeOrchestrator;
  maxTotalChunks?: number;
}

export interface RegisteredCryptoControllers {
  relayEngine: RelayEngine;
  handshakeController: HandshakeController;
  messageController: MessageController;
  fileController: FileController;
}

/** Instantiates and registers the handshake, message, and file controllers onto the router. */
export function registerCryptoRoutes(
  deps: CryptoRoutesDeps,
): RegisteredCryptoControllers {
  const cipherEngine = deps.cipherEngine ?? new WebCryptoGcmCipher();
  const kxOrchestrator = deps.kxOrchestrator ?? new KeyExchangeOrchestrator();

  const relayEngine = new RelayEngine({
    sessionStore: deps.sessionStore,
    roomStore: deps.roomStore,
    cipherEngine,
    sender: deps.sender,
    logger: deps.logger,
  });

  const handshakeController = new HandshakeController({
    sessionStore: deps.sessionStore,
    kxOrchestrator,
    serverIdentity: deps.serverIdentity,
    logger: deps.logger,
    onSecurityChanged: deps.onSecurityChanged,
  });
  const messageController = new MessageController({ relayEngine });
  const fileController = new FileController({
    fileStorage: deps.fileStorage,
    cipherEngine,
    relayEngine,
    logger: deps.logger,
    maxTotalChunks: deps.maxTotalChunks,
  });

  handshakeController.register(deps.router);
  messageController.register(deps.router);
  fileController.register(deps.router);

  return {
    relayEngine,
    handshakeController,
    messageController,
    fileController,
  };
}
