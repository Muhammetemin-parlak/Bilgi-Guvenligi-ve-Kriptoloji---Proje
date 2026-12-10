import { ServerLogger } from "./core/server-logger.ts";
import { MessageRouter } from "./router/message-router.ts";
import { FileStorageService } from "./store/file-storage-service.ts";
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
  public readonly fileStorage: FileStorageService;
  public readonly router: MessageRouter;
  public readonly gateway: SocketGateway;

  private cleanupTimer: NodeJS.Timeout | null = null;
  private readonly fileTtlMs: number;

  constructor(options: ServerAppOptions = {}) {
    this.port = options.port ?? 8080;
    this.host = options.host ?? "0.0.0.0";
    this.fileTtlMs = options.fileTtlMs ?? 60 * 60 * 1000; // 1 saat

    this.logger = new ServerLogger();
    this.sessionStore = new SessionStore();
    this.fileStorage = new FileStorageService(options.storageDir);
    this.router = new MessageRouter(this.sessionStore, this.logger);
    this.gateway = new SocketGateway(this.sessionStore, this.router, this.logger);

    this.registerRoutes();
  }

  public async start(): Promise<void> {
    await this.fileStorage.init();
    await this.gateway.listen(this.port, this.host);

    this.cleanupTimer = setInterval(() => {
      void this.fileStorage.cleanupExpired(this.fileTtlMs);
    }, 10 * 60 * 1000);
    this.cleanupTimer.unref();

    console.log(`[SERVER] WebSocket sunucusu ws://${this.host}:${this.port} adresinde dinliyor.`);
  }

  public async stop(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    await this.gateway.close();
  }

  /**
   * 1. Kişi transport/router omurgası hazır.
   * 2. Kişi controller'ları (Handshake, Message, File) eklendiğinde rotalar buraya bağlanır.
   */
  private registerRoutes(): void {
    // Rotalar ilgili controller modülleri tamamlandığında router.register(...) ile bağlanacak.
  }
}