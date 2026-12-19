export const AAD_DOMAIN = "kripto-aad-v1" as const;
export const AAD_VERSION = 1 as const;

const utf8Encoder = new TextEncoder();

export interface MessageAadInput {
  messageId: string;
  /** Raw wire roomId; null/undefined maps to "". Never pass UI activeRoomId fallback. */
  roomId?: string | null;
  /** Original sender clientId (preserved across hop-by-hop re-encryption and history). */
  from: string;
  mode: "SECURE";
  /** Directional monotonic sequence counter bound to the current session key. */
  seq: number;
}

export interface FileChunkAadInput {
  transferId: string;
  chunkIndex: number;
  /** Raw wire roomId; null/undefined maps to "". */
  roomId?: string | null;
  /** Directional monotonic sequence counter bound to the current session key. */
  seq: number;
}

function assertNonNegativeSafeInteger(value: number, fieldName: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${fieldName} negatif olmayan güvenli bir tam sayı olmalıdır.`);
  }
}

export function buildMessageAadString(input: MessageAadInput): string {
  assertNonNegativeSafeInteger(input.seq, "seq");
  return JSON.stringify([
    AAD_DOMAIN,
    "message",
    AAD_VERSION,
    input.messageId,
    input.roomId ?? "",
    input.from,
    input.mode,
    input.seq,
  ]);
}

export function buildMessageAad(input: MessageAadInput): Uint8Array {
  return utf8Encoder.encode(buildMessageAadString(input));
}

export function buildFileChunkAadString(input: FileChunkAadInput): string {
  assertNonNegativeSafeInteger(input.chunkIndex, "chunkIndex");
  assertNonNegativeSafeInteger(input.seq, "seq");
  return JSON.stringify([
    AAD_DOMAIN,
    "file.chunk",
    AAD_VERSION,
    input.transferId,
    input.chunkIndex,
    input.roomId ?? "",
    input.seq,
  ]);
}

export function buildFileChunkAad(input: FileChunkAadInput): Uint8Array {
  return utf8Encoder.encode(buildFileChunkAadString(input));
}
