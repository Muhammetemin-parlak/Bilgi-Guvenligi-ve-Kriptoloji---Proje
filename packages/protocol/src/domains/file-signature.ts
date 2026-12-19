export const FILE_SIGNATURE_DOMAIN = "kripto-file-v1" as const;
export const FILE_SIGNATURE_VERSION = 1 as const;

const utf8Encoder = new TextEncoder();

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

function assertNonNegativeSafeInteger(value: number, fieldName: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${fieldName} negatif olmayan güvenli bir tam sayı olmalıdır.`);
  }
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
