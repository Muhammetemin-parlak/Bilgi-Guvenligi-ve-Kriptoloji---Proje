import { randomBytes } from "node:crypto";
import type { CipherEngine } from "@kripto/crypto";
import {
  chatHistoryPayloadSchema,
  roomBanPayloadSchema,
  roomCodeCreatePayloadSchema,
  roomCodeRevokePayloadSchema,
  roomCreatePayloadSchema,
  roomDestroyPayloadSchema,
  roomJoinPayloadSchema,
  roomKickPayloadSchema,
  roomLeavePayloadSchema,
  roomListPayloadSchema,
  roomPreviewPayloadSchema,
  roomUpdatePayloadSchema,
  sessionProfilePayloadSchema,
} from "@kripto/protocol";
import type {
  ChatHistoryPayload,
  RoomBanPayload,
  RoomCodeCreatePayload,
  RoomCodeRevokePayload,
  RoomCreatePayload,
  RoomDestroyPayload,
  RoomJoinPayload,
  RoomKickPayload,
  RoomLeavePayload,
  RoomPreviewPayload,
  RoomUpdatePayload,
  SessionProfilePayload,
} from "@kripto/protocol";
import { encodeBase64 } from "../core/base64.ts";
import { RelayError } from "../core/relay-engine.ts";
import type { ServerLogger } from "../core/server-logger.ts";
import type { MessageRouter } from "../router/message-router.ts";
import type { RoomStore, ServerRoom } from "../store/room-store.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import type { RequestContext } from "../transport/request-context.ts";

export const ROOM_ROUTES = {
  profile: "session.profile",
  list: "room.list",
  preview: "room.preview",
  create: "room.create",
  update: "room.update",
  join: "room.join",
  leave: "room.leave",
  destroy: "room.destroy",
  codeCreate: "room.code.create",
  codeRevoke: "room.code.revoke",
  kick: "room.kick",
  ban: "room.ban",
  history: "chat.history",
} as const;

const WS_OPEN = 1;
const IV_BYTES = 16;

export interface RoomControllerDeps {
  roomStore: RoomStore;
  sessionStore: SessionStore;
  sender: PacketSender;
  logger: ServerLogger;
  cipherEngine?: CipherEngine;
  onBroadcastClientList?: () => void;
}

/**
 * Handles session profiles, room lifecycle/moderation RPCs, room history, and
 * pushes (`room.updated`, `room.destroyed`, `room.members`).
 */
export class RoomController {
  private readonly roomStore: RoomStore;
  private readonly sessionStore: SessionStore;
  private readonly sender: PacketSender;
  private readonly logger: ServerLogger;
  private readonly cipherEngine?: CipherEngine;
  private readonly onBroadcastClientList?: () => void;

  constructor(deps: RoomControllerDeps) {
    this.roomStore = deps.roomStore;
    this.sessionStore = deps.sessionStore;
    this.sender = deps.sender;
    this.logger = deps.logger;
    this.cipherEngine = deps.cipherEngine;
    this.onBroadcastClientList = deps.onBroadcastClientList;
  }

  public register(router: MessageRouter): void {
    router.register(ROOM_ROUTES.profile, sessionProfilePayloadSchema, (ctx, data) =>
      this.handleProfile(ctx, data),
    );
    router.register(ROOM_ROUTES.list, roomListPayloadSchema, (ctx) =>
      this.handleList(ctx),
    );
    router.register(ROOM_ROUTES.preview, roomPreviewPayloadSchema, (ctx, data) =>
      this.handlePreview(ctx, data),
    );
    router.register(ROOM_ROUTES.create, roomCreatePayloadSchema, (ctx, data) =>
      this.handleCreate(ctx, data),
    );
    router.register(ROOM_ROUTES.update, roomUpdatePayloadSchema, (ctx, data) =>
      this.handleUpdate(ctx, data),
    );
    router.register(ROOM_ROUTES.join, roomJoinPayloadSchema, (ctx, data) =>
      this.handleJoin(ctx, data),
    );
    router.register(ROOM_ROUTES.leave, roomLeavePayloadSchema, (ctx, data) =>
      this.handleLeave(ctx, data),
    );
    router.register(ROOM_ROUTES.destroy, roomDestroyPayloadSchema, (ctx, data) =>
      this.handleDestroy(ctx, data),
    );
    router.register(ROOM_ROUTES.codeCreate, roomCodeCreatePayloadSchema, (ctx, data) =>
      this.handleCodeCreate(ctx, data),
    );
    router.register(ROOM_ROUTES.codeRevoke, roomCodeRevokePayloadSchema, (ctx, data) =>
      this.handleCodeRevoke(ctx, data),
    );
    router.register(ROOM_ROUTES.kick, roomKickPayloadSchema, (ctx, data) =>
      this.handleKick(ctx, data),
    );
    router.register(ROOM_ROUTES.ban, roomBanPayloadSchema, (ctx, data) =>
      this.handleBan(ctx, data),
    );
    router.register(ROOM_ROUTES.history, chatHistoryPayloadSchema, (ctx, data) =>
      this.handleHistory(ctx, data),
    );
  }

  public handleProfile(ctx: RequestContext, data: SessionProfilePayload): void {
    if (data.displayName !== undefined) {
      const trimmed = data.displayName.trim();
      if (trimmed.length > 0) {
        ctx.session.name = trimmed;
      }
    }
    if (data.avatarUrl !== undefined) {
      ctx.session.avatarUrl = data.avatarUrl.trim();
    }

    this.onBroadcastClientList?.();
    this.broadcastMemberSecurityUpdate(ctx.clientId);

    ctx.replyOk({
      displayName: ctx.session.name,
      avatarUrl: ctx.session.avatarUrl,
    });
  }

  public handleList(ctx: RequestContext): void {
    const rooms = this.roomStore.listVisibleRooms(ctx.clientId);
    ctx.replyOk({ rooms });
  }

  public handlePreview(ctx: RequestContext, data: RoomPreviewPayload): void {
    const preview = this.roomStore.previewRoom(
      data.roomId,
      ctx.clientId,
      data.joinCode,
    );
    ctx.replyOk(preview);
  }

  public handleCreate(ctx: RequestContext, data: RoomCreatePayload): void {
    const previousRoomIds = this.roomStore.getClientRoomIds(ctx.clientId);
    const room = this.roomStore.createRoom(ctx.session, data);
    const summaryForOwner = this.roomStore.toRoomSummary(room, ctx.clientId);

    this.notifyLeftRooms(previousRoomIds, room.id);
    this.broadcastRoomUpdated(room);
    this.broadcastRoomMembers(room.id);

    ctx.replyOk({ room: summaryForOwner });
  }

  public handleUpdate(ctx: RequestContext, data: RoomUpdatePayload): void {
    this.guard(ctx, () => {
      const room = this.roomStore.updateRoom(data.roomId, ctx.clientId, data);
      this.broadcastRoomUpdated(room);
      ctx.replyOk({
        room: this.roomStore.toRoomSummary(room, ctx.clientId),
      });
    });
  }

  public handleJoin(ctx: RequestContext, data: RoomJoinPayload): void {
    this.guard(ctx, () => {
      const previousRoomIds = this.roomStore.getClientRoomIds(ctx.clientId);
      const room = this.roomStore.joinRoom(ctx.clientId, data);
      const members = this.roomStore.getRoomMembers(room.id, this.sessionStore);
      const summary = this.roomStore.toRoomSummary(room, ctx.clientId);

      this.notifyLeftRooms(previousRoomIds, room.id);
      this.broadcastRoomMembers(room.id);
      this.broadcastRoomUpdated(room);

      ctx.replyOk({
        roomId: room.id,
        room: summary,
        members,
      });
    });
  }

  public handleLeave(ctx: RequestContext, data: RoomLeavePayload): void {
    this.guard(ctx, () => {
      const room = this.roomStore.leaveRoom(data.roomId, ctx.clientId);
      this.broadcastRoomMembers(room.id);
      this.broadcastRoomUpdated(room);
      ctx.replyOk({ ok: true });
    });
  }

  public handleDestroy(ctx: RequestContext, data: RoomDestroyPayload): void {
    this.guard(ctx, () => {
      const { room, memberIds } = this.roomStore.destroyRoom(
        data.roomId,
        ctx.clientId,
      );
      const reason = data.reason ?? undefined;
      const payload = {
        roomId: data.roomId,
        ...(reason ? { reason } : {}),
      };

      if (room.visibility === "public") {
        this.broadcastToAllOpen("room.destroyed", payload);
      } else {
        this.broadcastToClients(memberIds, "room.destroyed", payload);
      }

      ctx.replyOk({ ok: true });
    });
  }

  public handleCodeCreate(
    ctx: RequestContext,
    data: RoomCodeCreatePayload,
  ): void {
    this.guard(ctx, () => {
      const { room, joinCode } = this.roomStore.createJoinCode(
        data.roomId,
        ctx.clientId,
        data.ttlMs,
      );
      this.broadcastRoomUpdated(room);
      ctx.replyOk({ joinCode });
    });
  }

  public handleCodeRevoke(
    ctx: RequestContext,
    data: RoomCodeRevokePayload,
  ): void {
    this.guard(ctx, () => {
      const room = this.roomStore.revokeJoinCode(
        data.roomId,
        ctx.clientId,
        data.codeId,
      );
      this.broadcastRoomUpdated(room);
      ctx.replyOk({ ok: true });
    });
  }

  public handleKick(ctx: RequestContext, data: RoomKickPayload): void {
    this.guard(ctx, () => {
      const room = this.roomStore.kickMember(
        data.roomId,
        ctx.clientId,
        data.clientId,
      );
      this.broadcastRoomMembers(room.id, [data.clientId]);
      this.broadcastRoomUpdated(room);
      ctx.replyOk({ ok: true });
    });
  }

  public handleBan(ctx: RequestContext, data: RoomBanPayload): void {
    this.guard(ctx, () => {
      const room = this.roomStore.banMember(
        data.roomId,
        ctx.clientId,
        data.clientId,
      );
      this.broadcastRoomMembers(room.id, [data.clientId]);
      this.broadcastRoomUpdated(room, [data.clientId]);
      ctx.replyOk({ ok: true });
    });
  }

  public handleHistory(ctx: RequestContext, data: ChatHistoryPayload): void {
    this.guard(ctx, () => {
      const room = this.roomStore.getRoom(data.roomId);
      if (!room) {
        throw new RelayError("ROOM_NOT_FOUND", `Oda bulunamadı: ${data.roomId}`);
      }
      if (room.bannedClientIds.has(ctx.clientId)) {
        throw new RelayError("BANNED", "Bu odadan yasaklandınız.");
      }
      if (!room.memberIds.has(ctx.clientId)) {
        throw new RelayError(
          "FORBIDDEN",
          "Oda geçmişini görüntülemek için odaya katılmalısınız.",
        );
      }
      const result = this.roomStore.getHistory(data.roomId, data);
      const messages = result.messages.map((msg) => {
        if (msg.mode === "SECURE" && this.cipherEngine) {
          if (!ctx.session.aesKey || ctx.session.aesKey.length !== IV_BYTES) {
            throw new RelayError(
              "HANDSHAKE_REQUIRED",
              "Şifreli oda geçmişini almak için el sıkışma tamamlanmalıdır.",
            );
          }
          const iv = randomBytes(IV_BYTES);
          const plainBytes = new TextEncoder().encode(msg.text);
          const cipherBytes = this.cipherEngine.encrypt(
            plainBytes,
            ctx.session.aesKey,
            iv,
          );
          return {
            id: msg.id,
            roomId: msg.roomId,
            from: msg.from,
            fromName: msg.fromName,
            mode: msg.mode,
            ...(msg.aesEngine ? { aesEngine: msg.aesEngine } : {}),
            iv: encodeBase64(iv),
            payload: encodeBase64(cipherBytes),
            timestamp: msg.timestamp,
            status: msg.status,
          };
        }
        return {
          id: msg.id,
          roomId: msg.roomId,
          from: msg.from,
          fromName: msg.fromName,
          mode: msg.mode,
          ...(msg.aesEngine ? { aesEngine: msg.aesEngine } : {}),
          iv: null,
          payload: msg.text,
          timestamp: msg.timestamp,
          status: msg.status,
        };
      });

      const isInitialPage =
        (data.beforeId === undefined || data.beforeId === null) &&
        (data.beforeTimestamp === undefined || data.beforeTimestamp === null);
      const transfers = isInitialPage
        ? this.roomStore.getTransfers(data.roomId)
        : undefined;

      ctx.replyOk({
        messages,
        hasMore: result.hasMore,
        ...(transfers !== undefined ? { transfers } : {}),
      });
    });
  }

  private notifyLeftRooms(previousRoomIds: string[], currentRoomId: string): void {
    for (const prevId of previousRoomIds) {
      if (prevId === currentRoomId) {
        continue;
      }
      const prevRoom = this.roomStore.getRoom(prevId);
      if (!prevRoom) {
        continue;
      }
      this.broadcastRoomMembers(prevId);
      this.broadcastRoomUpdated(prevRoom);
    }
  }

  public handleClientDisconnect(clientId: string): void {
    const affectedRoomIds = this.roomStore.removeMemberFromAllRooms(clientId);
    for (const roomId of affectedRoomIds) {
      const room = this.roomStore.getRoom(roomId);
      if (!room) {
        continue;
      }
      this.broadcastRoomMembers(roomId);
      this.broadcastRoomUpdated(room);
    }
  }

  public broadcastMemberSecurityUpdate(clientId: string): void {
    for (const roomId of this.roomStore.getClientRoomIds(clientId)) {
      this.broadcastRoomMembers(roomId);
    }
  }

  public cleanupExpiredRooms(): void {
    const expired = this.roomStore.cleanupExpiredRooms();
    for (const item of expired) {
      const payload = {
        roomId: item.roomId,
        reason: "Oda süresi dolduğu için otomatik olarak sonlandırıldı.",
      };
      if (item.visibility === "public") {
        this.broadcastToAllOpen("room.destroyed", payload);
      } else {
        this.broadcastToClients(item.memberIds, "room.destroyed", payload);
      }
    }
  }

  private broadcastRoomUpdated(room: ServerRoom, extraRecipients: string[] = []): void {
    if (room.visibility === "public") {
      const publicSummary = this.roomStore.toRoomSummary(room);
      this.broadcastToAllOpen("room.updated", { room: publicSummary });
      return;
    }

    const recipients = new Set<string>([...room.memberIds, ...extraRecipients]);
    for (const clientId of recipients) {
      const session = this.sessionStore.get(clientId);
      if (!session || session.socket.readyState !== WS_OPEN) {
        continue;
      }
      const summary = this.roomStore.toRoomSummary(room, clientId);
      this.sender.sendPush(session.socket, "room.updated", { room: summary });
    }
  }

  private broadcastRoomMembers(roomId: string, extraRecipients: string[] = []): void {
    const room = this.roomStore.getRoom(roomId);
    if (!room) {
      return;
    }
    const members = this.roomStore.getRoomMembers(roomId, this.sessionStore);
    const recipients = new Set<string>([...room.memberIds, ...extraRecipients]);
    this.broadcastToClients([...recipients], "room.members", {
      roomId,
      members,
    });
  }

  private broadcastToAllOpen(type: string, data: unknown): void {
    for (const session of this.sessionStore.getAll()) {
      if (session.socket.readyState === WS_OPEN) {
        this.sender.sendPush(session.socket, type, data);
      }
    }
  }

  private broadcastToClients(
    clientIds: string[],
    type: string,
    data: unknown,
  ): void {
    for (const clientId of clientIds) {
      const session = this.sessionStore.get(clientId);
      if (session && session.socket.readyState === WS_OPEN) {
        this.sender.sendPush(session.socket, type, data);
      }
    }
  }

  private guard(ctx: RequestContext, action: () => void): void {
    try {
      action();
    } catch (error) {
      if (error instanceof RelayError) {
        ctx.replyError(error.code, error.message);
        return;
      }
      this.logger.logError("room-controller", error);
      throw error;
    }
  }
}
