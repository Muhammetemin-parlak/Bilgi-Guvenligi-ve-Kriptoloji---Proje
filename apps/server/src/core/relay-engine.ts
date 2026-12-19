import { AES_IV_LENGTH_BYTES, AesDecryptError } from "@kripto/crypto";
import type { CipherEngine } from "@kripto/crypto";
import type { AesEngine, SecurityMode } from "@kripto/protocol";
import type { RoomStore, ServerRoom } from "../store/room-store.ts";
import type { Session } from "../store/session.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import { decodeBase64, encodeBase64, toHex } from "./base64.ts";
import { RelayError } from "./errors.ts";
import type { ServerLogger } from "./server-logger.ts";

export { RelayError } from "./errors.ts";

export interface RelayTextRequest {
  messageId: string;
  /** If provided, routes the message only to members of this room. */
  roomId?: string | null;
  /** If empty/null in direct mode, broadcasts to all eligible clients except sender. */
  to?: string | null;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  /** SECURE: Base64 16 bytes; INSECURE: null. */
  iv: string | null;
  /** SECURE: Base64 ciphertext; INSECURE: plaintext. */
  payload: string;
}

/** Immutable metadata describing a file transfer (`file.start` data). */
export interface FileTransferMeta {
  transferId: string;
  roomId?: string | null;
  /** If empty/null in direct mode, notifies all eligible clients except sender. */
  to?: string | null;
  senderId?: string;
  senderName?: string;
  fileName: string;
  mimeType: string;
  description?: string;
  sizeBytes: number;
  totalChunks: number;
  sha256: string;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  timestamp?: number;
}

export interface RelayEngineDeps {
  sessionStore: SessionStore;
  cipherEngine: CipherEngine;
  sender: PacketSender;
  logger: ServerLogger;
  roomStore?: RoomStore;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

/**
 * Hop-by-hop message & file relay engine.
 *
 * In SECURE mode, incoming traffic is decrypted with the sender's session key
 * and re-encrypted per recipient with the recipient's own key and a fresh IV.
 */
export class RelayEngine {
  private readonly sessionStore: SessionStore;
  private readonly cipherEngine: CipherEngine;
  private readonly sender: PacketSender;
  private readonly logger: ServerLogger;
  private readonly roomStore?: RoomStore;

  constructor(deps: RelayEngineDeps) {
    this.sessionStore = deps.sessionStore;
    this.cipherEngine = deps.cipherEngine;
    this.sender = deps.sender;
    this.logger = deps.logger;
    this.roomStore = deps.roomStore;
  }

  /** Relays a text message to target recipients and returns delivered client IDs. */
  public async relayText(
    sender: Session,
    request: RelayTextRequest,
  ): Promise<string[]> {
    if (request.roomId) {
      return this.relayRoomText(sender, request.roomId, request);
    }

    if (request.mode !== sender.mode) {
      throw new RelayError(
        "MODE_MISMATCH",
        `Mesaj modu (${request.mode}) oturum modu (${sender.mode}) ile uyuşmuyor.`,
      );
    }

    const senderKey = this.requireSenderKey(sender);
    const recipients = this.resolveRecipients(sender, request.to);
    const plain = await this.readPlaintext(request, senderKey);

    try {
      const plainText =
        request.mode === "INSECURE" ? request.payload : utf8Decoder.decode(plain);
      return await this.deliverTextToRecipients({
        sender,
        recipients,
        request,
        plain,
        plainText,
      });
    } finally {
      plain.fill(0);
    }
  }

  /** Forwards a read/delivery acknowledgement (`message.ack` push) to the original sender. */
  public async relayAck(
    sender: Session,
    targetClientId: string,
    refId: string,
  ): Promise<void> {
    const target = this.sessionStore.get(targetClientId);
    if (!target || target.clientId === sender.clientId || !target.isOpen()) {
      throw new RelayError(
        "TARGET_NOT_FOUND",
        `Hedef istemci bulunamadı: ${targetClientId}`,
      );
    }
    this.sender.sendPush(target.socket, "message.ack", {
      messageId: refId,
      from: sender.clientId,
    });
  }

  /** Pre-validates recipients (e.g., during `file.start`); throws `RelayError` if none eligible. */
  public findRecipients(
    sender: Session,
    to: string | null | undefined,
  ): Session[] {
    return this.resolveRecipients(sender, to);
  }

  /** Validates room membership, ban state, and room mode policy for file transfers. */
  public assertRoomTransferAllowed(
    sender: Session,
    roomId: string,
    mode: SecurityMode,
  ): void {
    const room = this.requireRoomMembership(sender.clientId, roomId);
    this.assertRoomModePolicy(sender, room, mode);
  }

  /** Returns whether the client is permitted to download a room-scoped file transfer. */
  public canAccessRoomTransfer(clientId: string, roomId: string): boolean {
    const room = this.roomStore?.getRoom(roomId);
    if (!room) {
      return false;
    }
    return !room.bannedClientIds.has(clientId) && room.memberIds.has(clientId);
  }

  /** Broadcasts `file.available` to eligible recipients once a file is verified and stored. */
  public async notifyFileReady(
    sender: Session,
    meta: FileTransferMeta,
  ): Promise<string[]> {
    if (meta.roomId) {
      const room = this.requireRoomMembership(sender.clientId, meta.roomId);
      const recipients = this.resolveRoomRecipients(sender.clientId, room, false);
      const timestamp = meta.timestamp ?? Date.now();
      const transferRecord = {
        transferId: meta.transferId,
        roomId: meta.roomId,
        from: sender.clientId,
        fromName: sender.name,
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        ...(meta.description ? { description: meta.description } : {}),
        sizeBytes: meta.sizeBytes,
        totalChunks: meta.totalChunks,
        sha256: meta.sha256,
        mode: meta.mode,
        ...(meta.mode === "SECURE" && meta.aesEngine
          ? { aesEngine: meta.aesEngine }
          : {}),
        timestamp,
      };
      this.roomStore?.appendTransfer(meta.roomId, transferRecord);
      for (const recipient of recipients) {
        this.sender.sendPush(recipient.socket, "file.available", transferRecord);
      }
      return recipients.map((r) => r.clientId);
    }

    const recipients = this.resolveRecipients(sender, meta.to);
    for (const recipient of recipients) {
      this.sender.sendPush(recipient.socket, "file.available", {
        transferId: meta.transferId,
        from: sender.clientId,
        fromName: sender.name,
        fileName: meta.fileName,
        sizeBytes: meta.sizeBytes,
        sha256: meta.sha256,
        mode: meta.mode,
      });
    }
    return recipients.map((r) => r.clientId);
  }

  /**
   * Streams a stored file to the recipient as `file.start`, `file.chunk` (0..N-1), and `file.end` pushes.
   * In SECURE mode each chunk is encrypted with the recipient's key and a fresh IV.
   */
  public async streamFileToClient(
    target: Session,
    meta: FileTransferMeta,
    chunks: AsyncIterable<Uint8Array>,
  ): Promise<void> {
    if (!target.isOpen()) {
      throw new RelayError(
        "TARGET_NOT_FOUND",
        `Hedef istemci bağlı değil: ${target.clientId}`,
      );
    }

    const isRoomTransfer = Boolean(meta.roomId);
    if (!isRoomTransfer && target.mode !== meta.mode) {
      throw new RelayError(
        "MODE_MISMATCH",
        "İstemci modu dosyanın modu ile uyuşmuyor.",
      );
    }
    const key = meta.mode === "INSECURE" ? null : this.requireAesKey(target);

    this.sender.sendPush(target.socket, "file.start", {
      transferId: meta.transferId,
      to: target.clientId,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      sizeBytes: meta.sizeBytes,
      totalChunks: meta.totalChunks,
      sha256: meta.sha256,
      mode: meta.mode,
      ...(isRoomTransfer
        ? {
            roomId: meta.roomId,
            ...(meta.senderId ? { from: meta.senderId } : {}),
            ...(meta.senderName ? { fromName: meta.senderName } : {}),
            ...(meta.description ? { description: meta.description } : {}),
            ...(meta.mode === "SECURE" && meta.aesEngine
              ? { aesEngine: meta.aesEngine }
              : {}),
          }
        : {}),
    });

    let index = 0;
    let cipherPreview: string | undefined;
    for await (const plain of chunks) {
      if (!target.isOpen()) {
        throw new RelayError(
          "TARGET_NOT_FOUND",
          `Hedef istemci akış sırasında ayrıldı: ${target.clientId}`,
        );
      }
      let iv: string | null = null;
      let payload: string;
      if (key === null) {
        payload = encodeBase64(plain);
      } else {
        const ivBytes = this.cipherEngine.generateIv();
        const cipher = await this.cipherEngine.encrypt(plain, key, ivBytes);
        iv = encodeBase64(ivBytes);
        payload = encodeBase64(cipher);
        cipherPreview ??= toHex(cipher.subarray(0, AES_IV_LENGTH_BYTES));
      }
      this.sender.sendPush(target.socket, "file.chunk", {
        transferId: meta.transferId,
        ...(isRoomTransfer ? { roomId: meta.roomId } : {}),
        chunkIndex: index,
        iv,
        payload,
      });
      index += 1;
    }

    if (index !== meta.totalChunks) {
      throw new Error(
        `Dosya ${index} dilim üretti, beklenen ${meta.totalChunks}.`,
      );
    }
    this.sender.sendPush(
      target.socket,
      "file.end",
      isRoomTransfer
        ? {
            transferId: meta.transferId,
            roomId: meta.roomId,
            sha256: meta.sha256,
          }
        : { transferId: meta.transferId },
    );
    this.logger.logRelayTraffic(
      "server",
      target.clientId,
      meta.mode,
      `[dosya] ${meta.fileName} (${meta.sizeBytes} bayt, ${index} dilim)`,
      cipherPreview,
    );
  }

  private async relayRoomText(
    sender: Session,
    roomId: string,
    request: RelayTextRequest,
  ): Promise<string[]> {
    const room = this.requireRoomMembership(sender.clientId, roomId);
    this.assertRoomModePolicy(sender, room, request.mode);

    const senderKey =
      request.mode === "INSECURE" ? null : this.requireAesKey(sender);
    const recipients = this.resolveRoomRecipients(
      sender.clientId,
      room,
      request.mode === "SECURE",
    );
    const plain = await this.readPlaintext(request, senderKey);

    try {
      const plainText =
        request.mode === "INSECURE" ? request.payload : utf8Decoder.decode(plain);
      const timestamp = Date.now();

      this.roomStore?.appendMessage(roomId, {
        id: request.messageId,
        roomId,
        from: sender.clientId,
        fromName: sender.name,
        mode: request.mode,
        ...(request.mode === "SECURE" && request.aesEngine
          ? { aesEngine: request.aesEngine }
          : {}),
        text: plainText,
        timestamp,
        status: "sent",
      });

      return await this.deliverTextToRecipients({
        sender,
        recipients,
        request,
        plain,
        plainText,
        roomId,
        timestamp,
      });
    } finally {
      plain.fill(0);
    }
  }

  private async deliverTextToRecipients(params: {
    sender: Session;
    recipients: Session[];
    request: RelayTextRequest;
    plain: Uint8Array;
    plainText: string;
    roomId?: string;
    timestamp?: number;
  }): Promise<string[]> {
    const { sender, recipients, request, plain, plainText, roomId, timestamp } =
      params;
    const delivered: string[] = [];

    for (const recipient of recipients) {
      let outIv: string | null = null;
      let outPayload = request.payload;
      let cipherPreview: string | undefined;

      if (request.mode === "SECURE") {
        const iv = this.cipherEngine.generateIv();
        const cipher = await this.cipherEngine.encrypt(
          plain,
          recipient.aesKey as Uint8Array,
          iv,
        );
        outIv = encodeBase64(iv);
        outPayload = encodeBase64(cipher);
        cipherPreview = toHex(cipher.subarray(0, AES_IV_LENGTH_BYTES));
      }

      this.sender.sendPush(recipient.socket, "chat.message", {
        messageId: request.messageId,
        ...(roomId ? { roomId } : {}),
        from: sender.clientId,
        fromName: sender.name,
        mode: request.mode,
        ...(roomId && request.mode === "SECURE" && request.aesEngine
          ? { aesEngine: request.aesEngine }
          : {}),
        iv: outIv,
        payload: outPayload,
        ...(timestamp !== undefined ? { timestamp } : {}),
      });
      this.logger.logRelayTraffic(
        sender.clientId,
        recipient.clientId,
        request.mode,
        plainText,
        cipherPreview,
      );
      delivered.push(recipient.clientId);
    }

    return delivered;
  }

  private requireRoomMembership(clientId: string, roomId: string): ServerRoom {
    const room = this.roomStore?.getRoom(roomId);
    if (!room) {
      throw new RelayError("ROOM_NOT_FOUND", `Oda bulunamadı: ${roomId}`);
    }
    if (room.bannedClientIds.has(clientId)) {
      throw new RelayError("BANNED", "Bu odadan yasaklandınız.");
    }
    if (!room.memberIds.has(clientId)) {
      throw new RelayError("FORBIDDEN", "Bu odaya üye değilsiniz.");
    }
    return room;
  }

  private assertRoomModePolicy(
    sender: Session,
    room: ServerRoom,
    requestedMode: SecurityMode,
  ): void {
    if (room.mode === "SECURE" && requestedMode === "INSECURE") {
      throw new RelayError(
        "MODE_MISMATCH",
        "Güvenli odada şifresiz trafik gönderilemez.",
      );
    }
    if (requestedMode === "SECURE") {
      this.requireAesKey(sender);
    }
  }

  private resolveRoomRecipients(
    senderClientId: string,
    room: ServerRoom,
    requireSecureKey: boolean,
  ): Session[] {
    const recipients: Session[] = [];
    for (const memberId of room.memberIds) {
      if (memberId === senderClientId) {
        continue;
      }
      const session = this.sessionStore.get(memberId);
      if (!session || !session.isOpen()) {
        continue;
      }
      if (requireSecureKey && !session.hasValidKey()) {
        continue;
      }
      recipients.push(session);
    }
    return recipients;
  }

  private requireSenderKey(sender: Session): Uint8Array | null {
    if (sender.mode === "INSECURE") {
      return null;
    }
    return this.requireAesKey(sender);
  }

  private requireAesKey(session: Session): Uint8Array {
    if (!session.hasValidKey() || session.aesKey === null) {
      throw new RelayError(
        "HANDSHAKE_REQUIRED",
        "SECURE modda önce anahtar değişimi tamamlanmalıdır.",
      );
    }
    return session.aesKey;
  }

  /** Returns plaintext bytes: UTF-8 payload in INSECURE mode, decrypted bytes in SECURE mode. */
  private async readPlaintext(
    request: RelayTextRequest,
    senderKey: Uint8Array | null,
  ): Promise<Uint8Array> {
    if (senderKey === null) {
      if (request.iv !== null) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          "INSECURE modda iv null olmalıdır.",
        );
      }
      return utf8Encoder.encode(request.payload);
    }

    const iv = request.iv === null ? null : decodeBase64(request.iv);
    const cipher = decodeBase64(request.payload);
    if (
      iv === null ||
      iv.length !== AES_IV_LENGTH_BYTES ||
      cipher === null ||
      cipher.length === 0
    ) {
      throw new RelayError(
        "INVALID_PAYLOAD",
        "iv (16 bayt) ve payload geçerli Base64 olmalıdır.",
      );
    }
    try {
      return await this.cipherEngine.decrypt(cipher, senderKey, iv);
    } catch (error) {
      if (error instanceof AesDecryptError) {
        throw new RelayError(
          "DECRYPT_FAILED",
          "Mesaj gönderenin anahtarıyla çözülemedi.",
        );
      }
      throw error;
    }
  }

  /** Resolves eligible open recipients matching the sender's mode and readiness. */
  private resolveRecipients(
    sender: Session,
    to: string | null | undefined,
  ): Session[] {
    if (to !== undefined && to !== null && to !== "") {
      const target = this.sessionStore.get(to);
      if (!target || target.clientId === sender.clientId || !target.isOpen()) {
        throw new RelayError(
          "TARGET_NOT_FOUND",
          `Hedef istemci bulunamadı: ${to}`,
        );
      }
      if (target.mode !== sender.mode || !target.isReady()) {
        throw new RelayError(
          "MODE_MISMATCH",
          "Hedef istemci aynı güvenlik modunda ve hazır değil.",
        );
      }
      return [target];
    }

    const others = this.sessionStore
      .getOtherClients(sender.clientId)
      .filter((s) => s.isOpen());
    if (others.length === 0) {
      throw new RelayError(
        "TARGET_NOT_FOUND",
        "Mesajın iletileceği başka bir istemci bağlı değil.",
      );
    }
    const eligible = others.filter((s) => s.mode === sender.mode && s.isReady());
    if (eligible.length === 0) {
      throw new RelayError(
        "MODE_MISMATCH",
        "Diğer istemciler aynı güvenlik modunda değil.",
      );
    }
    return eligible;
  }
}
