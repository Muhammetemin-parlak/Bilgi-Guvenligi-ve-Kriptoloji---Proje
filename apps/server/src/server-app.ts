import type { FileController } from "./controllers/file-controller.ts";
import { registerCryptoRoutes } from "./controllers/register-controllers.ts";
import { RoomController } from "./controllers/room-controller.ts";
import {
  DEFAULT_FILE_TTL_MS,
  DEFAULT_HOST,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_FRAME_BYTES,
  DEFAULT_MAX_TOTAL_CHUNKS,
  DEFAULT_MAX_TOTAL_STORAGE_BYTES,
  DEFAULT_PORT,
  DEFAULT_SERVER_CERT_PATH,
  DEFAULT_SERVER_PRIVATE_KEY_PATH,
} from "./core/config.ts";
import {
  loadServerIdentityFromFiles,
} from "./core/server-identity.ts";
import type { ServerIdentity } from "./core/server-identity.ts";
import { ServerLogger } from "./core/server-logger.ts";
import {
  createDefaultServerCipher,
  type ServerCipher,
} from "./core/session-aead.ts";
import { MessageRouter } from "./router/message-router.ts";
import { FileStorageService } from "./store/file-storage-service.ts";
import { MediaAssetStore } from "./store/media-asset-store.ts";
import { RoomStore } from "./store/room-store.ts";
import { SessionStore } from "./store/session-store.ts";
import { SocketGateway } from "./transport/socket-gateway.ts";

export interface ServerAppOptions {
  port?: number;
  host?: string;
  storageDir?: string;
  fileTtlMs?: number;
  serverCertPath?: string;
  serverPrivateKeyPath?: string;
  serverIdentity?: ServerIdentity;
  maxFileBytes?: number;
  maxTotalStorageBytes?: number;
  maxTotalChunks?: number;
  maxFrameBytes?: number;
  cipherEngine?: ServerCipher;
}

export class ServerApp {
  public readonly port: number;
  public readonly host: string;
  public readonly logger: ServerLogger;
  public readonly sessionStore: SessionStore;
  public readonly roomStore: RoomStore;
  public readonly fileStorage: FileStorageService;
  public readonly mediaAssets: MediaAssetStore;
  public readonly router: MessageRouter;
  public readonly gateway: SocketGateway;
  public readonly roomController: RoomController;
  public fileController: FileController | null = null;
  public serverIdentity: ServerIdentity | null = null;

  private cleanupTimer: NodeJS.Timeout | null = null;
  private started = false;
  private routesRegistered = false;
  private readonly fileTtlMs: number;
  private readonly serverCertPath: string;
  private readonly serverPrivateKeyPath: string;
  private readonly maxTotalChunks: number;
  private readonly cipherEngine: ServerCipher;

  constructor(options: ServerAppOptions = {}) {
    this.port = options.port ?? DEFAULT_PORT;
    this.host = options.host ?? DEFAULT_HOST;
    this.fileTtlMs = options.fileTtlMs ?? DEFAULT_FILE_TTL_MS;
    this.serverCertPath = options.serverCertPath ?? DEFAULT_SERVER_CERT_PATH;
    this.serverPrivateKeyPath =
      options.serverPrivateKeyPath ?? DEFAULT_SERVER_PRIVATE_KEY_PATH;
    this.maxTotalChunks = options.maxTotalChunks ?? DEFAULT_MAX_TOTAL_CHUNKS;
    const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    const maxTotalStorageBytes =
      options.maxTotalStorageBytes ?? DEFAULT_MAX_TOTAL_STORAGE_BYTES;
    const maxFrameBytes = options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES;

    this.cipherEngine = options.cipherEngine ?? createDefaultServerCipher();
    this.logger = new ServerLogger();
    this.sessionStore = new SessionStore();
    this.roomStore = new RoomStore();
    this.fileStorage = new FileStorageService(
      options.storageDir,
      maxFileBytes,
      maxTotalStorageBytes,
    );
    this.mediaAssets = new MediaAssetStore();
    this.router = new MessageRouter(
      this.sessionStore,
      this.logger,
      maxFrameBytes,
    );
    this.gateway = new SocketGateway(
      this.sessionStore,
      this.router,
      this.logger,
      maxFrameBytes,
      this.mediaAssets,
    );
    this.roomController = new RoomController({
      roomStore: this.roomStore,
      sessionStore: this.sessionStore,
      sender: this.gateway,
      cipherEngine: this.cipherEngine,
      mediaAssets: this.mediaAssets,
      onBroadcastClientList: () => this.gateway.broadcastClientList(),
      onRoomRemoved: (roomId) => {
        if (this.fileController) {
          void this.fileController.purgeRoomTransfers(roomId).catch((err) => {
            this.logger.logError("room:purge-files", err);
          });
        }
      },
    });

    if (options.serverIdentity) {
      this.installIdentityAndRoutes(options.serverIdentity);
    }

    this.roomController.register(this.router);
    this.gateway.setOnDisconnect((clientId) => {
      this.roomController.handleClientDisconnect(clientId);
      if (this.fileController) {
        void this.fileController.handleClientDisconnect(clientId).catch((err) => {
          this.logger.logError("disconnect:files", err);
        });
      }
    });
  }

  private installIdentityAndRoutes(identity: ServerIdentity): void {
    if (this.routesRegistered) {
      return;
    }
    this.serverIdentity = identity;
    const { fileController } = registerCryptoRoutes({
      router: this.router,
      sessionStore: this.sessionStore,
      fileStorage: this.fileStorage,
      sender: this.gateway,
      logger: this.logger,
      serverIdentity: identity,
      roomStore: this.roomStore,
      cipherEngine: this.cipherEngine,
      maxTotalChunks: this.maxTotalChunks,
      onSecurityChanged: (clientId) => {
        this.gateway.broadcastClientList();
        this.roomController.broadcastMemberSecurityUpdate(clientId);
      },
    });
    this.fileController = fileController;
    this.routesRegistered = true;
  }

  public getBoundPort(): number {
    return this.gateway.getBoundPort() ?? this.port;
  }

  public async start(): Promise<void> {
    if (this.started) {
      return;
    }
    // Fail-fast: load and validate server certificate & private key before opening socket.
    if (!this.serverIdentity) {
      const identity = await loadServerIdentityFromFiles(
        this.serverCertPath,
        this.serverPrivateKeyPath,
      );
      this.installIdentityAndRoutes(identity);
    }

    await this.fileStorage.init();
    await this.gateway.listen(this.port, this.host);
    this.started = true;

    this.cleanupTimer = setInterval(() => {
      void this.fileStorage
        .cleanupExpired(this.fileTtlMs)
        .then((expiredIds) => {
          this.fileController?.pruneTransfers(expiredIds);
        })
        .catch((error) => {
          this.logger.logError("cleanup:files", error);
        });
      this.roomController.cleanupExpiredRooms();
    }, 60 * 1000);
    this.cleanupTimer.unref();

    console.log(
      `[SERVER] WebSocket sunucusu ws://${this.host}:${this.getBoundPort()} adresinde dinliyor.`,
    );
  }

  public async stop(): Promise<void> {
    this.started = false;
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    await this.fileStorage.closeAllActiveHandles();
    await this.gateway.close();
  }
}
