import {
  importEcdsaP256PublicKey,
  parseP256PublicKeyBase64,
} from "@kripto/crypto";
import {
  buildMessageAad,
  chatHistoryPayloadSchema,
  publicKey65Base64Schema,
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
  ChatHistoryWireMessage,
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
import { RelayError } from "../core/errors.ts";
import {
  encryptForSession,
  type ServerCipher,
} from "../core/session-aead.ts";
import type { MessageRouter } from "../router/message-router.ts";
import {
  MediaAssetError,
  type MediaAssetKind,
  MediaAssetStore,
} from "../store/media-asset-store.ts";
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

const utf8Encoder = new TextEncoder();

export interface RoomControllerDeps {
  roomStore: RoomStore;
  sessionStore: SessionStore;
  sender: PacketSender;
  cipherEngine: ServerCipher;
  mediaAssets?: MediaAssetStore;
  onBroadcastClientList?: () => void;
  onRoomRemoved?: (roomId: string) => void;
}

/**
 * Handles session profiles, room lifecycle/moderation RPCs, room history, and
 * pushes (`room.updated`, `room.destroyed`, `room.members`).
 */
export class RoomController {
  private readonly roomStore: RoomStore;
  private readonly sessionStore: SessionStore;
  private readonly sender: PacketSender;
  private readonly cipherEngine: ServerCipher;
  private readonly mediaAssets: MediaAssetStore;
  private readonly onBroadcastClientList?: () => void;
  private readonly onRoomRemoved?: (roomId: string) => void;

  constructor(deps: RoomControllerDeps) {
    this.roomStore = deps.roomStore;
    this.sessionStore = deps.sessionStore;
    this.sender = deps.sender;
    this.cipherEngine = deps.cipherEngine;
    this.mediaAssets = deps.mediaAssets ?? new MediaAssetStore();
    this.onBroadcastClientList = deps.onBroadcastClientList;
    this.onRoomRemoved = deps.onRoomRemoved;
  }

  private async ingestMediaAsset(
    kind: MediaAssetKind,
    rawUrl: string,
  ): Promise<string> {
    try {
      return await this.mediaAssets.ingestUrl(kind, rawUrl);
    } catch (error) {
      if (error instanceof MediaAssetError) {
        throw new RelayError("INVALID_PAYLOAD", error.message);
      }
      throw error;
    }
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

  public async handleProfile(
    ctx: RequestContext,
    data: SessionProfilePayload,
  ): Promise<void> {
    if (data.publicKeyBase64 !== undefined) {
      let validPoint = publicKey65Base64Schema.safeParse(
        data.publicKeyBase64,
      ).success;
      if (validPoint) {
        try {
          await importEcdsaP256PublicKey(
            parseP256PublicKeyBase64(data.publicKeyBase64),
          );
        } catch {
          validPoint = false;
        }
      }
      if (!validPoint) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          "Geçersiz ECDSA P-256 açık anahtar (65 bayt sıkıştırılmamış Base64 bekleniyor).",
        );
      }
      if (
        ctx.session.publicKeyBase64 !== null &&
        ctx.session.publicKeyBase64 !== data.publicKeyBase64
      ) {
        throw new RelayError(
          "FORBIDDEN",
          "Aynı oturum içinde cihaz açık anahtarı değiştirilemez.",
        );
      }
      ctx.session.publicKeyBase64 = data.publicKeyBase64;
    }

    if (data.displayName !== undefined) {
      const trimmed = data.displayName.trim();
      if (trimmed.length > 0) {
        ctx.session.name = trimmed;
      }
    }
    if (data.avatarUrl !== undefined) {
      ctx.session.avatarUrl = await this.ingestMediaAsset(
        "avatars",
        data.avatarUrl,
      );
    }

    ctx.replyOk({
      displayName: ctx.session.name,
      avatarUrl: ctx.session.avatarUrl,
      ...(ctx.session.publicKeyBase64
        ? { publicKeyBase64: ctx.session.publicKeyBase64 }
        : {}),
    });

    this.onBroadcastClientList?.();
    this.broadcastMemberSecurityUpdate(ctx.clientId);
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

  public async handleCreate(
    ctx: RequestContext,
    data: RoomCreatePayload,
  ): Promise<void> {
    const normalizedInput: RoomCreatePayload =
      data.bannerImageUrl !== undefined
        ? {
            ...data,
            bannerImageUrl: await this.ingestMediaAsset(
              "banners",
              data.bannerImageUrl,
            ),
          }
        : data;
    const previousRoomIds = this.roomStore.getClientRoomIds(ctx.clientId);
    const room = this.roomStore.createRoom(ctx.session, normalizedInput);
    const summaryForOwner = this.roomStore.toRoomSummary(room, ctx.clientId);

    ctx.replyOk({ room: summaryForOwner });
    this.notifyLeftRooms(previousRoomIds, room.id);
    this.broadcastRoomUpdated(room);
    this.broadcastRoomMembers(room.id);
  }

  public async handleUpdate(
    ctx: RequestContext,
    data: RoomUpdatePayload,
  ): Promise<void> {
    const normalizedInput: RoomUpdatePayload =
      typeof data.bannerImageUrl === "string"
        ? {
            ...data,
            bannerImageUrl: await this.ingestMediaAsset(
              "banners",
              data.bannerImageUrl,
            ),
          }
        : data;
    const previousVisibility = this.roomStore.getRoom(data.roomId)?.visibility;
    const room = this.roomStore.updateRoom(
      data.roomId,
      ctx.clientId,
      normalizedInput,
    );

    ctx.replyOk({
      room: this.roomStore.toRoomSummary(room, ctx.clientId),
    });

    if (previousVisibility === "public" && room.visibility === "private") {
      // Notify all open sessions with viewer-scoped summaries so non-members drop
      // the newly private room without leaking join codes.
      for (const session of this.sessionStore.getAll()) {
        if (!session.isOpen()) {
          continue;
        }
        const summary = this.roomStore.toRoomSummary(room, session.clientId);
        this.sender.sendPush(session.socket, "room.updated", { room: summary });
      }
    } else {
      this.broadcastRoomUpdated(room);
    }
  }

  public handleJoin(ctx: RequestContext, data: RoomJoinPayload): void {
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
  }

  public handleLeave(ctx: RequestContext, data: RoomLeavePayload): void {
    const room = this.roomStore.leaveRoom(data.roomId, ctx.clientId);
    this.broadcastRoomMembers(room.id);
    this.broadcastRoomUpdated(room);
    ctx.replyOk({ ok: true });
  }

  public handleDestroy(ctx: RequestContext, data: RoomDestroyPayload): void {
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

    this.onRoomRemoved?.(data.roomId);
    ctx.replyOk({ ok: true });
  }

  public handleCodeCreate(
    ctx: RequestContext,
    data: RoomCodeCreatePayload,
  ): void {
    const { room, joinCode } = this.roomStore.createJoinCode(
      data.roomId,
      ctx.clientId,
      data.ttlMs,
    );
    this.broadcastRoomUpdated(room);
    ctx.replyOk({ joinCode });
  }

  public handleCodeRevoke(
    ctx: RequestContext,
    data: RoomCodeRevokePayload,
  ): void {
    const room = this.roomStore.revokeJoinCode(
      data.roomId,
      ctx.clientId,
      data.codeId,
    );
    this.broadcastRoomUpdated(room);
    ctx.replyOk({ ok: true });
  }

  public handleKick(ctx: RequestContext, data: RoomKickPayload): void {
    const room = this.roomStore.kickMember(
      data.roomId,
      ctx.clientId,
      data.clientId,
    );
    this.broadcastRoomMembers(room.id, [data.clientId]);
    this.broadcastRoomUpdated(room);
    ctx.replyOk({ ok: true });
  }

  public handleBan(ctx: RequestContext, data: RoomBanPayload): void {
    const room = this.roomStore.banMember(
      data.roomId,
      ctx.clientId,
      data.clientId,
    );
    // Deliver the updated banned list before the member removal snapshot so
    // clients treat the eviction as a ban rather than a kick.
    this.broadcastRoomUpdated(room, [data.clientId]);
    this.broadcastRoomMembers(room.id, [data.clientId]);
    ctx.replyOk({ ok: true });
  }

  public async handleHistory(
    ctx: RequestContext,
    data: ChatHistoryPayload,
  ): Promise<void> {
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
    const hasSecureMessages = result.messages.some((msg) => msg.mode === "SECURE");

    if (!hasSecureMessages) {
      const messages: ChatHistoryWireMessage[] = result.messages.map((msg) => ({
        id: msg.id,
        roomId: msg.roomId,
        from: msg.from,
        fromName: msg.fromName,
        mode: msg.mode,
        ...(msg.aesEngine ? { aesEngine: msg.aesEngine } : {}),
        nonce: null,
        seq: null,
        payload: msg.text,
        timestamp: msg.timestamp,
        status: msg.status,
      }));
      ctx.replyOk({
        messages,
        hasMore: result.hasMore,
        transfers: result.transfers,
      });
      return;
    }

    if (!ctx.session.hasValidKey() || ctx.session.aesKey === null) {
      throw new RelayError(
        "HANDSHAKE_REQUIRED",
        "Şifreli oda geçmişini almak için el sıkışma tamamlanmalıdır.",
      );
    }

    const sessionKey = ctx.session.aesKey;
    await ctx.session.enqueueSend(async () => {
      if (!ctx.session.isOpen()) {
        return;
      }
      if (ctx.session.aesKey !== sessionKey) {
        throw new RelayError(
          "HANDSHAKE_REQUIRED",
          "Geçmiş şifrelenirken oturum anahtarı değişti.",
        );
      }

      const messages: ChatHistoryWireMessage[] = [];
      for (const msg of result.messages) {
        if (msg.mode === "SECURE") {
          const plainBytes = utf8Encoder.encode(msg.text);
          let encrypted: Awaited<ReturnType<typeof encryptForSession>>;
          try {
            encrypted = await encryptForSession({
              session: ctx.session,
              sessionKey,
              cipherEngine: this.cipherEngine,
              plainBytes,
              buildAad: (outSeq) =>
                buildMessageAad({
                  messageId: msg.id,
                  roomId: msg.roomId,
                  from: msg.from,
                  mode: "SECURE",
                  seq: outSeq,
                }),
            });
          } finally {
            plainBytes.fill(0);
          }
          messages.push({
            id: msg.id,
            roomId: msg.roomId,
            from: msg.from,
            fromName: msg.fromName,
            mode: msg.mode,
            ...(msg.aesEngine ? { aesEngine: msg.aesEngine } : {}),
            nonce: encrypted.nonceBase64,
            seq: encrypted.seq,
            payload: encrypted.payloadBase64,
            timestamp: msg.timestamp,
            status: msg.status,
          });
        } else {
          messages.push({
            id: msg.id,
            roomId: msg.roomId,
            from: msg.from,
            fromName: msg.fromName,
            mode: msg.mode,
            ...(msg.aesEngine ? { aesEngine: msg.aesEngine } : {}),
            nonce: null,
            seq: null,
            payload: msg.text,
            timestamp: msg.timestamp,
            status: msg.status,
          });
        }
      }

      ctx.replyOk({
        messages,
        hasMore: result.hasMore,
        transfers: result.transfers,
      });
    });
  }

  private notifyLeftRooms(
    previousRoomIds: string[],
    currentRoomId: string,
  ): void {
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
      this.onRoomRemoved?.(item.roomId);
    }
  }

  private broadcastRoomUpdated(
    room: ServerRoom,
    extraRecipients: string[] = [],
  ): void {
    if (room.visibility === "public") {
      const publicSummary = this.roomStore.toRoomSummary(room);
      this.broadcastToAllOpen("room.updated", { room: publicSummary });
      return;
    }

    const recipients = new Set<string>([
      ...room.memberIds,
      room.ownerId,
      ...extraRecipients,
    ]);
    for (const clientId of recipients) {
      const session = this.sessionStore.get(clientId);
      if (!session || !session.isOpen()) {
        continue;
      }
      const summary = this.roomStore.toRoomSummary(room, clientId);
      this.sender.sendPush(session.socket, "room.updated", { room: summary });
    }
  }

  private broadcastRoomMembers(
    roomId: string,
    extraRecipients: string[] = [],
  ): void {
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
      if (session.isOpen()) {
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
      if (session && session.isOpen()) {
        this.sender.sendPush(session.socket, type, data);
      }
    }
  }
}
