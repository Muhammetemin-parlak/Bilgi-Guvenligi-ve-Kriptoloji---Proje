import { ServerApp } from "./server-app.ts";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "0.0.0.0";
const storageDir = process.env.STORAGE_DIR;

const app = new ServerApp({
  port,
  host,
  ...(storageDir ? { storageDir } : {}),
});

async function main(): Promise<void> {
  await app.start();

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`\n[SERVER] ${signal} sinyali alındı, sunucu kapatılıyor...`);
    await app.stop();
    process.exit(0);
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