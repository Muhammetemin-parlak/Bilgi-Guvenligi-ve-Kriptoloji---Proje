import { MAX_FRAME_BYTES } from "@kripto/protocol";

export const DEFAULT_PORT = 3001;
export const DEFAULT_HOST = "0.0.0.0";
export const DEFAULT_SERVER_CERT_PATH = "apps/server/certs/dev-server-cert.json";
export const DEFAULT_SERVER_PRIVATE_KEY_PATH = ".local/dev-server-private-key.jwk";
export const DEFAULT_MAX_FILE_BYTES = 26_214_400; // 25 MiB
export const DEFAULT_MAX_TOTAL_STORAGE_BYTES = 500 * 1024 * 1024; // 500 MiB
export const DEFAULT_FILE_TTL_MS = 60 * 60 * 1000; // 1 hour
export const DEFAULT_MAX_TOTAL_CHUNKS = 512;
export const DEFAULT_MAX_FRAME_BYTES = 262_144; // 256 KiB

export interface ServerConfig {
  port: number;
  host: string;
  storageDir?: string;
  serverCertPath: string;
  serverPrivateKeyPath: string;
  maxFileBytes: number;
  maxTotalStorageBytes: number;
  maxTotalChunks: number;
  maxFrameBytes: number;
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_PORT;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(
      `Geçersiz PORT değeri: "${raw}" (0..65535 arası tam sayı olmalı)`,
    );
  }
  return parsed;
}

function parsePositiveIntEnv(
  name: string,
  raw: string | undefined,
  fallback: number,
  maxAllowed?: number,
): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(
      `Geçersiz ${name} değeri: "${raw}" (pozitif tam sayı olmalı)`,
    );
  }
  if (maxAllowed !== undefined && parsed > maxAllowed) {
    throw new Error(
      `Geçersiz ${name} değeri: "${raw}" (üst sınır: ${maxAllowed})`,
    );
  }
  return parsed;
}

/** Loads and validates server configuration from environment variables. */
export function loadServerConfig(
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  const storageDir = env.STORAGE_DIR?.trim();
  const serverCertPath =
    env.KRIPTO_SERVER_CERT_PATH?.trim() || DEFAULT_SERVER_CERT_PATH;
  const serverPrivateKeyPath =
    env.KRIPTO_SERVER_PRIVATE_KEY_PATH?.trim() || DEFAULT_SERVER_PRIVATE_KEY_PATH;

  return {
    port: parsePort(env.PORT),
    host: env.HOST?.trim() || DEFAULT_HOST,
    ...(storageDir ? { storageDir } : {}),
    serverCertPath,
    serverPrivateKeyPath,
    maxFileBytes: parsePositiveIntEnv(
      "KRIPTO_MAX_FILE_BYTES",
      env.KRIPTO_MAX_FILE_BYTES,
      DEFAULT_MAX_FILE_BYTES,
    ),
    maxTotalStorageBytes: parsePositiveIntEnv(
      "KRIPTO_MAX_TOTAL_STORAGE_BYTES",
      env.KRIPTO_MAX_TOTAL_STORAGE_BYTES,
      DEFAULT_MAX_TOTAL_STORAGE_BYTES,
    ),
    maxTotalChunks: parsePositiveIntEnv(
      "KRIPTO_MAX_TOTAL_CHUNKS",
      env.KRIPTO_MAX_TOTAL_CHUNKS,
      DEFAULT_MAX_TOTAL_CHUNKS,
    ),
    maxFrameBytes: parsePositiveIntEnv(
      "KRIPTO_MAX_FRAME_BYTES",
      env.KRIPTO_MAX_FRAME_BYTES,
      DEFAULT_MAX_FRAME_BYTES,
      MAX_FRAME_BYTES,
    ),
  };
}
