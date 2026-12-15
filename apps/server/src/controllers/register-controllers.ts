import { CipherEngine, KeyExchangeOrchestrator } from "@kripto/crypto";
import type { ServerLogger } from "../core/server-logger.ts";
import { RelayEngine } from "../core/relay-engine.ts";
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
  /** SocketGateway (PacketSender) */
  sender: PacketSender;
  logger: ServerLogger;
  roomStore?: RoomStore;
  onSecurityChanged?: (clientId: string) => void;
  /** Verilmezse sunucu MANUAL (kütüphanesiz) AES kullanır. */
  cipherEngine?: CipherEngine;
  kxOrchestrator?: KeyExchangeOrchestrator;
}

/**
 * 2. Kişi'nin üç controller'ını (Handshake, Message, File) ve RelayEngine'i oluşturup tüm rotaları
 * router'a bağlar. ServerApp.registerRoutes() içinden TEK çağrıyla kullanılır.
 */
export function registerCryptoRoutes(deps: CryptoRoutesDeps): { relayEngine: RelayEngine } {
  const cipherEngine = deps.cipherEngine ?? new CipherEngine("MANUAL");
  const kxOrchestrator = deps.kxOrchestrator ?? new KeyExchangeOrchestrator();

  const relayEngine = new RelayEngine({
    sessionStore: deps.sessionStore,
    roomStore: deps.roomStore,
    cipherEngine,
    sender: deps.sender,
    logger: deps.logger,
  });

  new HandshakeController({
    sessionStore: deps.sessionStore,
    kxOrchestrator,
    logger: deps.logger,
    onSecurityChanged: deps.onSecurityChanged,
  }).register(deps.router);
  new MessageController({ relayEngine }).register(deps.router);
  new FileController({
    fileStorage: deps.fileStorage,
    cipherEngine,
    relayEngine,
    logger: deps.logger,
  }).register(deps.router);

  return { relayEngine };
}
