import { ServerApp } from "./server-app.ts";

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return 3001;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Geçersiz PORT değeri: "${raw}" (0..65535 arası tam sayı olmalı)`);
  }
  return parsed;
}

const port = parsePort(process.env.PORT);
const host = process.env.HOST ?? "0.0.0.0";
const storageDir = process.env.STORAGE_DIR;

const app = new ServerApp({
  port,
  host,
  ...(storageDir ? { storageDir } : {}),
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
