import type {
  ServerRoom,
  StoredRoomMessage,
  StoredRoomTransfer,
} from "./room-models.ts";

const MAX_ROOM_HISTORY = 500;
const MAX_ROOM_TRANSFERS = 100;

export function appendRoomMessage(
  room: ServerRoom,
  message: StoredRoomMessage,
): void {
  room.messages.push(message);
  if (room.messages.length > MAX_ROOM_HISTORY) {
    room.messages.splice(0, room.messages.length - MAX_ROOM_HISTORY);
  }
}

export function appendRoomTransfer(
  room: ServerRoom,
  transfer: StoredRoomTransfer,
): void {
  const existingIndex = room.transfers.findIndex(
    (item) => item.transferId === transfer.transferId,
  );
  if (existingIndex >= 0) {
    room.transfers[existingIndex] = transfer;
    return;
  }
  room.transfers.push(transfer);
  if (room.transfers.length > MAX_ROOM_TRANSFERS) {
    room.transfers.splice(0, room.transfers.length - MAX_ROOM_TRANSFERS);
  }
}

export function queryRoomHistory(
  room: ServerRoom,
  options: {
    limit?: number;
    beforeTimestamp?: number | null;
    beforeId?: string | null;
  } = {},
): {
  messages: StoredRoomMessage[];
  transfers: StoredRoomTransfer[];
  hasMore: boolean;
} {
  const limit = Math.min(200, Math.max(1, options.limit ?? 30));
  const isInitialPage =
    (options.beforeId === undefined || options.beforeId === null) &&
    (options.beforeTimestamp === undefined || options.beforeTimestamp === null);

  let endIndex = room.messages.length;
  let matchedById = false;
  if (options.beforeId) {
    const idx = room.messages.findIndex((msg) => msg.id === options.beforeId);
    if (idx >= 0) {
      endIndex = idx;
      matchedById = true;
    }
  }
  if (
    !matchedById &&
    options.beforeTimestamp !== undefined &&
    options.beforeTimestamp !== null
  ) {
    const idx = room.messages.findIndex(
      (msg) => msg.timestamp >= (options.beforeTimestamp as number),
    );
    if (idx >= 0) {
      endIndex = idx;
    }
  }

  const startIndex = Math.max(0, endIndex - limit);
  const messages = room.messages.slice(startIndex, endIndex);
  const hasMore = startIndex > 0;

  const upperBoundTs = isInitialPage
    ? Number.POSITIVE_INFINITY
    : matchedById
      ? (room.messages[endIndex]?.timestamp ?? Number.POSITIVE_INFINITY)
      : (options.beforeTimestamp ??
          room.messages[endIndex]?.timestamp ??
          Number.POSITIVE_INFINITY);
  const lowerBoundTs =
    hasMore && messages.length > 0
      ? (messages[0]?.timestamp ?? Number.NEGATIVE_INFINITY)
      : Number.NEGATIVE_INFINITY;

  const transfers = room.transfers.filter(
    (transfer) =>
      transfer.timestamp >= lowerBoundTs && transfer.timestamp < upperBoundTs,
  );

  return {
    messages,
    transfers,
    hasMore,
  };
}
