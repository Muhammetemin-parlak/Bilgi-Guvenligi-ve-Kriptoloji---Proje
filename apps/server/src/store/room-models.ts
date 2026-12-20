import { randomInt, randomUUID } from "node:crypto";
import type {
  AesEngine,
  RoomBannerPreset,
  RoomJoinCode,
  RoomPreviewSummary,
  RoomSummary,
  RoomVisibility,
  SecurityMode,
} from "@kripto/protocol";

export interface StoredRoomMessage {
  id: string;
  roomId: string;
  from: string;
  fromName: string;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  text: string;
  timestamp: number;
  status: "sent";
}

export interface StoredRoomTransfer {
  transferId: string;
  roomId: string;
  from: string;
  fromName: string;
  fileName: string;
  mimeType: string;
  description?: string;
  sizeBytes: number;
  totalChunks: number;
  sha256: string;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  senderPublicKeyBase64?: string;
  authorSignatureBase64?: string;
  timestamp: number;
}

export interface ServerRoom {
  id: string;
  name: string;
  description?: string;
  banner?: RoomBannerPreset;
  bannerImageUrl?: string;
  visibility: RoomVisibility;
  mode: SecurityMode;
  ttlMs: number | null;
  ownerId: string;
  bannedClientIds: Set<string>;
  memberIds: Set<string>;
  joinCodes: RoomJoinCode[];
  createdAt: number;
  expiresAt: number | null;
  messages: StoredRoomMessage[];
  transfers: StoredRoomTransfer[];
}

export interface ExpiredRoomInfo {
  roomId: string;
  visibility: RoomVisibility;
  memberIds: string[];
}

export function generateSixDigitJoinCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

export function createSlugId(name: string): string {
  const base = name
    .toLowerCase()
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ı", "i")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const prefix = base || "oda";
  return `${prefix}-${randomUUID().slice(0, 6)}`;
}

export function getActiveJoinCodes(
  room: ServerRoom,
  now: number,
): RoomJoinCode[] {
  return room.joinCodes.filter(
    (grant) => grant.expiresAt === null || grant.expiresAt > now,
  );
}

export function buildRoomSummary(
  room: ServerRoom,
  viewerClientId?: string,
  now = Date.now(),
): RoomSummary {
  const canViewCodes =
    room.visibility === "private" &&
    (viewerClientId === undefined ||
      room.ownerId === viewerClientId ||
      room.memberIds.has(viewerClientId));
  const activeCodes = canViewCodes ? getActiveJoinCodes(room, now) : [];

  return {
    id: room.id,
    name: room.name,
    ...(room.description ? { description: room.description } : {}),
    ...(room.banner ? { banner: room.banner } : {}),
    ...(room.bannerImageUrl ? { bannerImageUrl: room.bannerImageUrl } : {}),
    visibility: room.visibility,
    mode: room.mode,
    ttlMs: room.ttlMs,
    ownerId: room.ownerId,
    bannedClientIds: [...room.bannedClientIds],
    memberCount: room.memberIds.size,
    ...(canViewCodes && activeCodes[0] ? { joinCode: activeCodes[0].code } : {}),
    ...(canViewCodes && activeCodes.length > 0
      ? { joinCodes: activeCodes }
      : {}),
    createdAt: room.createdAt,
  };
}

export function buildPreviewSummary(room: ServerRoom): RoomPreviewSummary {
  return {
    id: room.id,
    name: room.name,
    ...(room.description ? { description: room.description } : {}),
    ...(room.banner ? { banner: room.banner } : {}),
    ...(room.bannerImageUrl ? { bannerImageUrl: room.bannerImageUrl } : {}),
    visibility: room.visibility,
    mode: room.mode,
    memberCount: room.memberIds.size,
    createdAt: room.createdAt,
  };
}
