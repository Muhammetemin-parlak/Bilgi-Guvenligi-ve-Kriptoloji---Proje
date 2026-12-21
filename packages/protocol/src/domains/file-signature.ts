import { assertNonNegativeSafeInteger, utf8Encoder } from "./primitives.ts";

export const FILE_SIGNATURE_DOMAIN = "kripto-file-v1" as const;
export const FILE_SIGNATURE_VERSION = 1 as const;

export interface FileAuthorshipSigningInput {
  transferId: string;
  /** Raw wire roomId; null/undefined maps to "". Never pass UI activeRoomId fallback. */
  roomId?: string | null;
  /** Uploader clientId. */
  from: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  totalChunks: number;
  /** 64-character hex SHA-256 digest (normalized to lowercase). */
  sha256: string;
}

export function buildFileAuthorshipSigningString(
  input: FileAuthorshipSigningInput,
): string {
  assertNonNegativeSafeInteger(input.sizeBytes, "sizeBytes");
  assertNonNegativeSafeInteger(input.totalChunks, "totalChunks");
  return JSON.stringify([
    FILE_SIGNATURE_DOMAIN,
    FILE_SIGNATURE_VERSION,
    input.transferId,
    input.roomId ?? "",
    input.from,
    input.fileName,
    input.mimeType,
    input.sizeBytes,
    input.totalChunks,
    input.sha256.toLowerCase(),
  ]);
}

export function buildFileAuthorshipSigningBytes(
  input: FileAuthorshipSigningInput,
): Uint8Array {
  return utf8Encoder.encode(buildFileAuthorshipSigningString(input));
}
