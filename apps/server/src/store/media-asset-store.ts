import { webCryptoSha256 } from "@kripto/crypto";
import { decodeBase64Strict } from "@kripto/protocol";

export type MediaAssetKind = "avatars" | "banners";

export const MAX_AVATAR_BYTES = 128 * 1024; // 128 KiB
export const MAX_BANNER_BYTES = 512 * 1024; // 512 KiB
export const DEFAULT_MAX_CACHED_ASSETS = 512;

export type MediaAssetErrorCode = "TOO_LARGE" | "INVALID_IMAGE";

export class MediaAssetError extends Error {
  public readonly code: MediaAssetErrorCode;

  constructor(code: MediaAssetErrorCode, message: string) {
    super(message);
    this.name = "MediaAssetError";
    this.code = code;
  }
}

export interface DetectedImageFormat {
  contentType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  extension: "png" | "jpg" | "webp" | "gif";
}

export interface StoredMediaAsset {
  kind: MediaAssetKind;
  hash: string;
  extension: DetectedImageFormat["extension"];
  contentType: DetectedImageFormat["contentType"];
  url: string;
  bytes: Uint8Array;
}

const RELATIVE_ASSET_PATH_RE =
  /^\/(avatars|banners)\/([0-9a-f]{32}\.(?:png|jpg|webp|gif))$/;
const DATA_URL_RE = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i;

/**
 * Validates raw image bytes strictly by magic-byte header (PNG, JPEG, WebP, GIF).
 * Rejects SVG, HTML, text, and corrupted payloads regardless of declared MIME type.
 */
export function detectImageFormat(
  bytes: Uint8Array,
): DetectedImageFormat | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: "image/png", extension: "png" };
  }

  // JPEG: FF D8 FF
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    bytes.byteLength >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { contentType: "image/gif", extension: "gif" };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }

  return null;
}

export function getMaxBytesForKind(kind: MediaAssetKind): number {
  return kind === "avatars" ? MAX_AVATAR_BYTES : MAX_BANNER_BYTES;
}

export interface MediaAssetStoreOptions {
  maxEntries?: number;
  maxAvatarBytes?: number;
  maxBannerBytes?: number;
}

/**
 * In-memory content-addressed store for user avatars and room banners.
 * Assets are keyed by SHA-256 content hash and exposed via immutable relative URLs
 * (`/avatars/<hash>.<ext>`, `/banners/<hash>.<ext>`).
 */
export class MediaAssetStore {
  private readonly assets = new Map<string, StoredMediaAsset>();
  private readonly maxEntries: number;
  private readonly maxAvatarBytes: number;
  private readonly maxBannerBytes: number;

  constructor(options: MediaAssetStoreOptions = {}) {
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_CACHED_ASSETS;
    this.maxAvatarBytes = options.maxAvatarBytes ?? MAX_AVATAR_BYTES;
    this.maxBannerBytes = options.maxBannerBytes ?? MAX_BANNER_BYTES;
  }

  public getMaxBytes(kind: MediaAssetKind): number {
    return kind === "avatars" ? this.maxAvatarBytes : this.maxBannerBytes;
  }

  public async storeBytes(
    kind: MediaAssetKind,
    bytes: Uint8Array,
  ): Promise<StoredMediaAsset> {
    const maxBytes = this.getMaxBytes(kind);
    if (bytes.byteLength === 0) {
      throw new MediaAssetError("INVALID_IMAGE", "Boş görsel yüklenemez.");
    }
    if (bytes.byteLength > maxBytes) {
      throw new MediaAssetError(
        "TOO_LARGE",
        `Görsel boyutu üst sınırı (${maxBytes} bayt) aşıyor.`,
      );
    }

    const format = detectImageFormat(bytes);
    if (!format) {
      throw new MediaAssetError(
        "INVALID_IMAGE",
        "Desteklenmeyen veya geçersiz görsel biçimi (yalnızca PNG, JPEG, WebP veya GIF).",
      );
    }

    const hash = (await webCryptoSha256(bytes)).slice(0, 32);
    const key = `${kind}/${hash}.${format.extension}`;
    const existing = this.assets.get(key);
    if (existing) {
      return existing;
    }

    const stored: StoredMediaAsset = {
      kind,
      hash,
      extension: format.extension,
      contentType: format.contentType,
      url: `/${key}`,
      bytes: new Uint8Array(bytes),
    };

    if (this.assets.size >= this.maxEntries) {
      const oldestKey = this.assets.keys().next().value;
      if (oldestKey !== undefined) {
        this.assets.delete(oldestKey);
      }
    }
    this.assets.set(key, stored);
    return stored;
  }

  /**
   * Normalizes an avatar/banner URL from a client payload:
   * - `""` stays empty (clears the asset)
   * - existing relative `/avatars/...` or `/banners/...` (or full URL pointing to it) is normalized to the relative path
   * - `data:image/...;base64,...` is decoded, magic-byte & size validated, stored, and replaced with its relative URL
   */
  public async ingestUrl(kind: MediaAssetKind, rawUrl: string): Promise<string> {
    const trimmed = rawUrl.trim();
    if (trimmed.length === 0) {
      return "";
    }

    const directMatch = RELATIVE_ASSET_PATH_RE.exec(trimmed);
    if (directMatch && directMatch[1] === kind) {
      return trimmed;
    }

    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      try {
        const parsed = new URL(trimmed);
        const pathMatch = RELATIVE_ASSET_PATH_RE.exec(parsed.pathname);
        if (pathMatch && pathMatch[1] === kind) {
          return parsed.pathname;
        }
        return trimmed;
      } catch {
        throw new MediaAssetError("INVALID_IMAGE", "Geçersiz görsel URL'si.");
      }
    }

    if (trimmed.startsWith("data:")) {
      const match = DATA_URL_RE.exec(trimmed);
      const rawBase64 = match?.[2];
      if (!rawBase64) {
        throw new MediaAssetError(
          "INVALID_IMAGE",
          "Geçersiz Base64 görsel verisi.",
        );
      }
      const cleanedBase64 = rawBase64.replace(/\s+/g, "");
      const maxBytes = this.getMaxBytes(kind);
      // Fast pre-check before allocating full decoded buffer.
      if (Math.floor((cleanedBase64.length * 3) / 4) - 2 > maxBytes) {
        throw new MediaAssetError(
          "TOO_LARGE",
          `Görsel boyutu üst sınırı (${maxBytes} bayt) aşıyor.`,
        );
      }
      const bytes = decodeBase64Strict(cleanedBase64);
      if (!bytes) {
        throw new MediaAssetError(
          "INVALID_IMAGE",
          "Geçersiz Base64 görsel kodlaması.",
        );
      }
      const stored = await this.storeBytes(kind, bytes);
      return stored.url;
    }

    throw new MediaAssetError(
      "INVALID_IMAGE",
      "Görsel yalnızca desteklenen bir dosya veya sunucu yolu olmalıdır.",
    );
  }

  public getByPath(pathname: string): StoredMediaAsset | null {
    const match = RELATIVE_ASSET_PATH_RE.exec(pathname);
    if (!match) {
      return null;
    }
    return this.assets.get(`${match[1]}/${match[2]}`) ?? null;
  }

  public get size(): number {
    return this.assets.size;
  }
}
