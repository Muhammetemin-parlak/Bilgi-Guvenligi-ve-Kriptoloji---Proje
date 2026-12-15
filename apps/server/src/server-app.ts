import { CipherEngine } from "@kripto/crypto";
import { registerCryptoRoutes } from "./controllers/register-controllers.ts";
import { RoomController } from "./controllers/room-controller.ts";
import { ServerLogger } from "./core/server-logger.ts";
import { MessageRouter } from "./router/message-router.ts";
import { FileStorageService } from "./store/file-storage-service.ts";
import { RoomStore } from "./store/room-store.ts";
import { SessionStore } from "./store/session-store.ts";
import { SocketGateway } from "./transport/socket-gateway.ts";

export interface ServerAppOptions {
  port?: number;
  host?: string;
  storageDir?: string;
  fileTtlMs?: number;
}

export class ServerApp {
  public readonly port: number;
  public readonly host: string;
  public readonly logger: ServerLogger;
  public readonly sessionStore: SessionStore;
  public readonly roomStore: RoomStore;
  public readonly fileStorage: FileStorageService;
  public readonly router: MessageRouter;
  public readonly gateway: SocketGateway;
  public readonly roomController: RoomController;

  private cleanupTimer: NodeJS.Timeout | null = null;
  private readonly fileTtlMs: number;
  private readonly cipherEngine = new CipherEngine("MANUAL");

  constructor(options: ServerAppOptions = {}) {
    this.port = options.port ?? 3001;
    this.host = options.host ?? "0.0.0.0";
    this.fileTtlMs = options.fileTtlMs ?? 60 * 60 * 1000; // 1 saat

    this.logger = new ServerLogger();
    this.sessionStore = new SessionStore();
    this.roomStore = new RoomStore();
    this.fileStorage = new FileStorageService(options.storageDir);
    this.router = new MessageRouter(this.sessionStore, this.logger);
    this.gateway = new SocketGateway(this.sessionStore, this.router, this.logger);
    this.roomController = new RoomController({
      roomStore: this.roomStore,
      sessionStore: this.sessionStore,
      sender: this.gateway,
      logger: this.logger,
      cipherEngine: this.cipherEngine,
      onBroadcastClientList: () => this.gateway.broadcastClientList(),
    });

    this.registerRoutes();
  }

  public getBoundPort(): number {
    return this.gateway.getBoundPort() ?? this.port;
  }

  public async start(): Promise<void> {
    await this.fileStorage.init();
    await this.gateway.listen(this.port, this.host);

    this.cleanupTimer = setInterval(() => {
      void this.fileStorage.cleanupExpired(this.fileTtlMs);
      this.roomController.cleanupExpiredRooms();
    }, 60 * 1000);
    this.cleanupTimer.unref();

    console.log(
      `[SERVER] WebSocket sunucusu ws://${this.host}:${this.getBoundPort()} adresinde dinliyor.`,
    );
  }

  public async stop(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    await this.gateway.close();
  }

  private registerRoutes(): void {
    registerCryptoRoutes({
      router: this.router,
      sessionStore: this.sessionStore,
      fileStorage: this.fileStorage,
      sender: this.gateway,
      logger: this.logger,
      roomStore: this.roomStore,
      cipherEngine: this.cipherEngine,
      onSecurityChanged: (clientId) => {
        this.gateway.broadcastClientList();
        this.roomController.broadcastMemberSecurityUpdate(clientId);
      },
    });
    this.roomController.register(this.router);
    this.gateway.setOnDisconnect((clientId) => {
      this.roomController.handleClientDisconnect(clientId);
    });
  }
}
