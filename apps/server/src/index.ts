import { loadServerConfig } from "./core/config.ts";
import { ServerApp } from "./server-app.ts";

const config = loadServerConfig(process.env);

const app = new ServerApp({
  port: config.port,
  host: config.host,
  ...(config.storageDir ? { storageDir: config.storageDir } : {}),
  serverCertPath: config.serverCertPath,
  serverPrivateKeyPath: config.serverPrivateKeyPath,
  maxFileBytes: config.maxFileBytes,
  maxTotalStorageBytes: config.maxTotalStorageBytes,
  maxTotalChunks: config.maxTotalChunks,
  maxFrameBytes: config.maxFrameBytes,
});

async function main(): Promise<void> {
  await app.start();

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`\n[SERVER] ${signal} sinyali alındı, sunucu kapatılıyor...`);
    try {
      await app.stop();
      process.exit(0);
    } catch (err) {
      app.logger.logError("shutdown", err);
      process.exit(1);
    }
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((err) => {
  app.logger.logError("startup", err);
  process.exit(1);
});
