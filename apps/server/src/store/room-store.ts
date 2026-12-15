import { randomInt, randomUUID } from "node:crypto";
import type {
  AesEngine,
  KeyExchangeMethod,
  RoomBannerPreset,
  RoomCreatePayload,
  RoomJoinCode,
  RoomMember,
  RoomPreviewResult,
  RoomPreviewSummary,
  RoomSummary,
  RoomUpdatePayload,
  RoomVisibility,
  SecurityMode,
} from "@kripto/protocol";
import { RelayError } from "../core/relay-engine.ts";
import type { Session } from "./session.ts";
import type { SessionStore } from "./session-store.ts";

const DEFAULT_ROOM_TTL_MS = 30 * 60_000;
const MAX_ROOM_HISTORY = 500;
const MAX_ROOM_TRANSFERS = 100;
const WS_OPEN = 1;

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

function generateSixDigitJoinCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

function createSlugId(name: string): string {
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

/**
 * In-memory room, membership, join-code, and recent room history registry.
 */
export class RoomStore {
  private readonly rooms = new Map<string, ServerRoom>();

  public getRoom(roomId: string): ServerRoom | undefined {
    const room = this.rooms.get(roomId);
    if (!room) {
      return undefined;
    }
    if (room.expiresAt !== null && room.expiresAt <= Date.now()) {
      return undefined;
    }
    return room;
  }

  public isMember(roomId: string, clientId: string): boolean {
    const room = this.getRoom(roomId);
    return room ? room.memberIds.has(clientId) : false;
  }

  public isBanned(roomId: string, clientId: string): boolean {
    const room = this.getRoom(roomId);
    return room ? room.bannedClientIds.has(clientId) : false;
  }

  public getMemberIds(roomId: string): string[] {
    const room = this.getRoom(roomId);
    return room ? [...room.memberIds] : [];
  }

  public getClientRoomIds(clientId: string): string[] {
    const now = Date.now();
    const roomIds: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.expiresAt !== null && room.expiresAt <= now) {
        continue;
      }
      if (room.memberIds.has(clientId)) {
        roomIds.push(room.id);
      }
    }
    return roomIds;
  }

  public listVisibleRooms(clientId: string): RoomSummary[] {
    const now = Date.now();
    const visible: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.expiresAt !== null && room.expiresAt <= now) {
        continue;
      }
      if (
        room.visibility === "public" ||
        room.memberIds.has(clientId) ||
        room.ownerId === clientId
      ) {
        visible.push(this.toRoomSummary(room, clientId));
      }
    }
    return visible;
  }

  public createRoom(owner: Session, input: RoomCreatePayload): ServerRoom {
    const now = Date.now();
    const requestedId = input.id?.trim();
    const id =
      requestedId && !this.rooms.has(requestedId)
        ? requestedId
        : createSlugId(input.name);

    const ttlMs =
      input.ttlMs === undefined ? DEFAULT_ROOM_TTL_MS : input.ttlMs;
    const expiresAt = ttlMs && ttlMs > 0 ? now + ttlMs : null;
    const trimmedDescription = input.description?.trim();
    const trimmedBannerUrl = input.bannerImageUrl?.trim();

    const joinCodes: RoomJoinCode[] =
      input.visibility === "private"
        ? [
            {
              id: "initial",
              code: generateSixDigitJoinCode(),
              createdAt: now,
              expiresAt: null,
            },
          ]
        : [];

    const room: ServerRoom = {
      id,
      name: input.name.trim(),
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      banner: input.banner ?? (input.mode === "SECURE" ? "indigo" : "amber"),
      ...(trimmedBannerUrl ? { bannerImageUrl: trimmedBannerUrl } : {}),
      visibility: input.visibility,
      mode: input.mode,
      ttlMs,
      ownerId: owner.clientId,
      bannedClientIds: new Set<string>(),
      memberIds: new Set<string>([owner.clientId]),
      joinCodes,
      createdAt: now,
      expiresAt,
      messages: [],
      transfers: [],
    };

    // Enforce single-room invariant: creating a room moves the client out of any previous room.
    this.removeMemberFromOtherRooms(owner.clientId, id);
    this.rooms.set(id, room);
    return room;
  }

  public updateRoom(
    roomId: string,
    requesterId: string,
    input: RoomUpdatePayload,
  ): ServerRoom {
    const room = this.requireRoom(roomId);
    this.requireOwner(room, requesterId);

    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (trimmed.length > 0) {
        room.name = trimmed;
      }
    }
    if (input.description !== undefined) {
      const trimmed = input.description.trim();
      room.description = trimmed.length > 0 ? trimmed : undefined;
    }
    if (input.mode !== undefined) {
      room.mode = input.mode;
    }
    if (input.banner !== undefined) {
      room.banner = input.banner;
    }
    if (input.bannerImageUrl === null) {
      room.bannerImageUrl = undefined;
    } else if (input.bannerImageUrl !== undefined) {
      const trimmed = input.bannerImageUrl.trim();
      room.bannerImageUrl = trimmed.length > 0 ? trimmed : undefined;
    }
    if (input.ttlMs !== undefined) {
      room.ttlMs = input.ttlMs;
      room.expiresAt =
        input.ttlMs && input.ttlMs > 0 ? Date.now() + input.ttlMs : null;
    }
    if (input.visibility !== undefined) {
      room.visibility = input.visibility;
      if (room.visibility === "private" && room.joinCodes.length === 0) {
        room.joinCodes.push({
          id: "initial",
          code: generateSixDigitJoinCode(),
          createdAt: Date.now(),
          expiresAt: null,
        });
      }
    }

    return room;
  }

  public joinRoom(
    clientId: string,
    input: { roomId?: string; joinCode?: string | null },
  ): ServerRoom {
    const now = Date.now();
    const trimmedCode = input.joinCode?.trim() ?? "";

    let room: ServerRoom | undefined;
    if (input.roomId) {
      room = this.requireRoom(input.roomId);
    } else if (trimmedCode.length > 0) {
      room = this.findRoomByJoinCode(trimmedCode, now);
      if (!room) {
        throw new RelayError(
          "INVALID_JOIN_CODE",
          "Bu katılım koduna ait aktif bir özel oda bulunamadı.",
        );
      }
    } else {
      throw new RelayError("INVALID_PAYLOAD", "roomId veya joinCode gereklidir.");
    }

    if (room.bannedClientIds.has(clientId)) {
      throw new RelayError("BANNED", "Bu odadan yasaklandınız.");
    }

    const isOwner = room.ownerId === clientId;
    if (room.visibility === "private" && !room.memberIds.has(clientId) && !isOwner) {
      const activeCodes = this.getActiveCodes(room, now);
      const valid =
        trimmedCode.length > 0 &&
        activeCodes.some((grant) => grant.code === trimmedCode);
      if (!valid) {
        throw new RelayError(
          "INVALID_JOIN_CODE",
          "Katılım kodu hatalı veya süresi dolmuş.",
        );
      }
    }

    // Enforce single-room invariant: a client can belong to at most one room at a time.
    this.removeMemberFromOtherRooms(clientId, room.id);
    room.memberIds.add(clientId);
    return room;
  }

  public previewRoom(
    roomId: string,
    viewerClientId: string,
    joinCode?: string | null,
  ): RoomPreviewResult {
    const room = this.getRoom(roomId);
    if (!room) {
      return {
        exists: false,
        roomId,
        requiresCode: false,
        codeValid: false,
        banned: false,
        alreadyMember: false,
        isOwner: false,
      };
    }

    if (room.bannedClientIds.has(viewerClientId)) {
      return {
        exists: true,
        roomId,
        visibility: room.visibility,
        requiresCode: false,
        codeValid: false,
        banned: true,
        alreadyMember: false,
        isOwner: false,
      };
    }

    const alreadyMember = room.memberIds.has(viewerClientId);
    const isOwner = room.ownerId === viewerClientId;
    if (room.visibility === "public") {
      return {
        exists: true,
        roomId,
        visibility: "public",
        requiresCode: false,
        codeValid: true,
        banned: false,
        alreadyMember,
        isOwner,
        room: this.toPreviewSummary(room),
      };
    }

    const trimmedCode = joinCode?.trim() ?? "";
    const activeCodes = this.getActiveCodes(room, Date.now());
    const codeMatches =
      trimmedCode.length > 0 &&
      activeCodes.some((grant) => grant.code === trimmedCode);
    const authorized = alreadyMember || isOwner || codeMatches;

    return {
      exists: true,
      roomId,
      visibility: "private",
      requiresCode: !(alreadyMember || isOwner),
      codeValid: codeMatches,
      banned: false,
      alreadyMember,
      isOwner,
      ...(authorized ? { room: this.toPreviewSummary(room) } : {}),
    };
  }

  public removeMemberFromOtherRooms(clientId: string, keepRoomId: string): ServerRoom[] {
    const leftRooms: ServerRoom[] = [];
    for (const room of this.rooms.values()) {
      if (room.id !== keepRoomId && room.memberIds.delete(clientId)) {
        leftRooms.push(room);
      }
    }
    return leftRooms;
  }

  public leaveRoom(roomId: string, clientId: string): ServerRoom {
    const room = this.requireRoom(roomId);
    room.memberIds.delete(clientId);
    return room;
  }

  public destroyRoom(
    roomId: string,
    requesterId: string,
  ): { room: ServerRoom; memberIds: string[] } {
    const room = this.requireRoom(roomId);
    this.requireOwner(room, requesterId);
    const memberIds = [...room.memberIds];
    this.rooms.delete(roomId);
    return { room, memberIds };
  }

  public createJoinCode(
    roomId: string,
    requesterId: string,
    ttlMs?: number | null,
  ): { room: ServerRoom; joinCode: RoomJoinCode } {
    const room = this.requireRoom(roomId);
    this.requireOwner(room, requesterId);

    const now = Date.now();
    room.joinCodes = this.getActiveCodes(room, now);

    const effectiveTtl = ttlMs === undefined ? 15 * 60_000 : ttlMs;
    const grant: RoomJoinCode = {
      id: `code-${now}-${randomUUID().slice(0, 6)}`,
      code: generateSixDigitJoinCode(),
      createdAt: now,
      expiresAt: effectiveTtl && effectiveTtl > 0 ? now + effectiveTtl : null,
    };
    room.joinCodes.push(grant);
    return { room, joinCode: grant };
  }

  public revokeJoinCode(
    roomId: string,
    requesterId: string,
    codeId: string,
  ): ServerRoom {
    const room = this.requireRoom(roomId);
    this.requireOwner(room, requesterId);

    if (codeId !== "initial") {
      room.joinCodes = room.joinCodes.filter((grant) => grant.id !== codeId);
    }
    return room;
  }

  public kickMember(
    roomId: string,
    requesterId: string,
    targetClientId: string,
  ): ServerRoom {
    const room = this.requireRoom(roomId);
    this.requireOwner(room, requesterId);
    if (targetClientId === room.ownerId) {
      throw new RelayError("INVALID_PAYLOAD", "Oda kurucusu odadan atılamaz.");
    }
    room.memberIds.delete(targetClientId);
    return room;
  }

  public banMember(
    roomId: string,
    requesterId: string,
    targetClientId: string,
  ): ServerRoom {
    const room = this.requireRoom(roomId);
    this.requireOwner(room, requesterId);
    if (targetClientId === room.ownerId) {
      throw new RelayError("INVALID_PAYLOAD", "Oda kurucusu yasaklanamaz.");
    }
    room.memberIds.delete(targetClientId);
    room.bannedClientIds.add(targetClientId);
    return room;
  }

  public removeMemberFromAllRooms(clientId: string): string[] {
    const affected: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.memberIds.delete(clientId)) {
        affected.push(room.id);
      }
    }
    return affected;
  }

  public toRoomSummary(room: ServerRoom, viewerClientId?: string): RoomSummary {
    const now = Date.now();
    const canViewCodes =
      room.visibility === "private" &&
      (viewerClientId === undefined ||
        room.ownerId === viewerClientId ||
        room.memberIds.has(viewerClientId));
    const activeCodes = canViewCodes ? this.getActiveCodes(room, now) : [];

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

  private toPreviewSummary(room: ServerRoom): RoomPreviewSummary {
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

  public getRoomMembers(roomId: string, sessionStore: SessionStore): RoomMember[] {
    const room = this.getRoom(roomId);
    if (!room) {
      return [];
    }
    const members: RoomMember[] = [];
    for (const clientId of room.memberIds) {
      const session = sessionStore.get(clientId);
      const online = session !== undefined && session.socket.readyState === WS_OPEN;
      const secure =
        session !== undefined && session.mode === "SECURE" && session.isReady();
      const method: KeyExchangeMethod | null = session?.kxMethod ?? null;
      members.push({
        clientId,
        name: session?.name ?? clientId,
        ...(session?.avatarUrl ? { avatarUrl: session.avatarUrl } : {}),
        secure,
        method,
        online,
      });
    }
    return members;
  }

  public appendMessage(roomId: string, message: StoredRoomMessage): void {
    const room = this.getRoom(roomId);
    if (!room) {
      return;
    }
    room.messages.push(message);
    if (room.messages.length > MAX_ROOM_HISTORY) {
      room.messages.splice(0, room.messages.length - MAX_ROOM_HISTORY);
    }
  }

  public appendTransfer(roomId: string, transfer: StoredRoomTransfer): void {
    const room = this.getRoom(roomId);
    if (!room) {
      return;
    }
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

  public getTransfers(roomId: string): StoredRoomTransfer[] {
    const room = this.requireRoom(roomId);
    return [...room.transfers];
  }

  public getHistory(
    roomId: string,
    options: {
      limit?: number;
      beforeTimestamp?: number | null;
      beforeId?: string | null;
    } = {},
  ): { messages: StoredRoomMessage[]; hasMore: boolean } {
    const room = this.requireRoom(roomId);
    const limit = Math.min(200, Math.max(1, options.limit ?? 30));

    let endIndex = room.messages.length;
    if (options.beforeId) {
      const idx = room.messages.findIndex((msg) => msg.id === options.beforeId);
      if (idx >= 0) {
        endIndex = idx;
      }
    } else if (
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
    return {
      messages: room.messages.slice(startIndex, endIndex),
      hasMore: startIndex > 0,
    };
  }

  public cleanupExpiredRooms(now = Date.now()): ExpiredRoomInfo[] {
    const expired: ExpiredRoomInfo[] = [];
    for (const [roomId, room] of this.rooms.entries()) {
      if (room.expiresAt !== null && room.expiresAt <= now) {
        expired.push({
          roomId,
          visibility: room.visibility,
          memberIds: [...room.memberIds],
        });
        this.rooms.delete(roomId);
      }
    }
    return expired;
  }

  private requireRoom(roomId: string): ServerRoom {
    const room = this.getRoom(roomId);
    if (!room) {
      throw new RelayError("ROOM_NOT_FOUND", `Oda bulunamadı: ${roomId}`);
    }
    return room;
  }

  private requireOwner(room: ServerRoom, requesterId: string): void {
    if (room.ownerId !== requesterId) {
      throw new RelayError(
        "FORBIDDEN",
        "Bu işlem yalnızca oda kurucusu tarafından yapılabilir.",
      );
    }
  }

  private getActiveCodes(room: ServerRoom, now: number): RoomJoinCode[] {
    return room.joinCodes.filter(
      (grant) => grant.expiresAt === null || grant.expiresAt > now,
    );
  }

  private findRoomByJoinCode(
    joinCode: string,
    now: number,
  ): ServerRoom | undefined {
    for (const room of this.rooms.values()) {
      if (room.expiresAt !== null && room.expiresAt <= now) {
        continue;
      }
      if (room.visibility !== "private") {
        continue;
      }
      const activeCodes = this.getActiveCodes(room, now);
      if (activeCodes.some((grant) => grant.code === joinCode)) {
        return room;
      }
    }
    return undefined;
  }
}
