import { bytesToHex, encodeBase64 } from "@kripto/crypto";
import {
  buildFileChunkAad,
  buildMessageAad,
} from "@kripto/protocol";
import type { AesEngine, SecurityMode } from "@kripto/protocol";
import type { RoomStore, ServerRoom } from "../store/room-store.ts";
import type { Session } from "../store/session.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import { RelayError } from "./errors.ts";
import type { ServerLogger } from "./server-logger.ts";
import {
  decryptFromSession,
  encryptForSession,
  type ServerCipher,
} from "./session-aead.ts";

export interface RelayTextRequest {
  messageId: string;
  /** Raw wire roomId; if provided, routes the message only to members of this room. */
  roomId?: string | null;
  /** If empty/null in direct mode, broadcasts to all eligible clients except sender. */
  to?: string | null;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  /** SECURE: Base64 12-byte nonce; INSECURE: null. */
  nonce: string | null;
  /** SECURE: directional monotonic counter (>= 0); INSECURE: null/undefined. */
  seq?: number | null;
  /** SECURE: Base64(ciphertext || 16B tag); INSECURE: plaintext. */
  payload: string;
}

/** Immutable metadata describing a file transfer (`file.start` + verified `file.end` signature data). */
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
  senderPublicKeyBase64?: string;
  authorSignatureBase64?: string;
  timestamp?: number;
}

export interface RelayEngineDeps {
  sessionStore: SessionStore;
  cipherEngine: ServerCipher;
  sender: PacketSender;
  logger: ServerLogger;
  roomStore?: RoomStore;
}

const utf8Decoder = new TextDecoder();

/**
 * Hop-by-hop message & file relay engine using AES-128-GCM + canonical AAD + directional `seq`.
 *
 * In SECURE mode, incoming traffic is decrypted with the sender's session key and verified
 * against `sender.recvSeq`, then re-encrypted per recipient with the recipient's own key,
 * a fresh 12-byte nonce, and the recipient's next `sendSeq` inside its outbound send queue.
 */
export class RelayEngine {
  private readonly sessionStore: SessionStore;
  private readonly cipherEngine: ServerCipher;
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
    const plain = await this.readPlaintext(sender, request, senderKey);

    try {
      const plainText =
        plain === null ? request.payload : utf8Decoder.decode(plain);
      return await this.deliverTextToRecipients({
        sender,
        recipients,
        request,
        plain,
        plainText,
      });
    } finally {
      plain?.fill(0);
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

  /** Broadcasts `file.available` with full authorship signature metadata to eligible recipients. */
  public async notifyFileReady(
    sender: Session,
    meta: FileTransferMeta,
  ): Promise<string[]> {
    const commonMetadata = {
      transferId: meta.transferId,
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
      ...(meta.senderPublicKeyBase64
        ? { senderPublicKeyBase64: meta.senderPublicKeyBase64 }
        : {}),
      ...(meta.authorSignatureBase64
        ? { authorSignatureBase64: meta.authorSignatureBase64 }
        : {}),
    };

    if (meta.roomId) {
      const room = this.requireRoomMembership(sender.clientId, meta.roomId);
      const recipients = this.resolveRoomRecipients(sender.clientId, room, false);
      const timestamp = meta.timestamp ?? Date.now();
      const transferRecord = {
        ...commonMetadata,
        roomId: meta.roomId,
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
      this.sender.sendPush(recipient.socket, "file.available", commonMetadata);
    }
    return recipients.map((r) => r.clientId);
  }

  /**
   * Streams a stored file to the recipient as `file.start`, `file.chunk` (0..N-1), and `file.end` pushes.
   * In SECURE mode each chunk is encrypted with the recipient's key, a fresh 12-byte nonce,
   * canonical file chunk AAD, and the recipient's next `sendSeq` in its outbound send queue.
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
      ...(isRoomTransfer ? { roomId: meta.roomId } : {}),
      ...(meta.senderId ? { from: meta.senderId } : {}),
      ...(meta.senderName ? { fromName: meta.senderName } : {}),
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
      ...(meta.senderPublicKeyBase64
        ? { senderPublicKeyBase64: meta.senderPublicKeyBase64 }
        : {}),
      ...(meta.authorSignatureBase64
        ? { authorSignatureBase64: meta.authorSignatureBase64 }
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

      const chunkIndex = index;
      if (key === null) {
        this.sender.sendPush(target.socket, "file.chunk", {
          transferId: meta.transferId,
          ...(isRoomTransfer ? { roomId: meta.roomId } : {}),
          chunkIndex,
          nonce: null,
          seq: null,
          payload: encodeBase64(plain),
        });
      } else {
        const plainCopy = new Uint8Array(plain);
        try {
          await target.enqueueSend(async () => {
            if (!target.isOpen()) {
              throw new RelayError(
                "TARGET_NOT_FOUND",
                `Hedef istemci akış sırasında ayrıldı: ${target.clientId}`,
              );
            }
            if (target.aesKey !== key) {
              throw new RelayError(
                "HANDSHAKE_REQUIRED",
                "Dosya aktarımı sırasında oturum anahtarı değişti.",
              );
            }
            const encrypted = await encryptForSession({
              session: target,
              sessionKey: key,
              cipherEngine: this.cipherEngine,
              plainBytes: plainCopy,
              buildAad: (outSeq) =>
                buildFileChunkAad({
                  transferId: meta.transferId,
                  chunkIndex,
                  roomId: meta.roomId ?? null,
                  seq: outSeq,
                }),
            });
            cipherPreview ??= bytesToHex(encrypted.cipherBytes.subarray(0, 16));
            this.sender.sendPush(target.socket, "file.chunk", {
              transferId: meta.transferId,
              ...(isRoomTransfer ? { roomId: meta.roomId } : {}),
              chunkIndex,
              nonce: encrypted.nonceBase64,
              seq: encrypted.seq,
              payload: encrypted.payloadBase64,
            });
          });
        } finally {
          plainCopy.fill(0);
        }
      }
      index += 1;
    }

    if (index !== meta.totalChunks) {
      throw new Error(
        `Dosya ${index} dilim üretti, beklenen ${meta.totalChunks}.`,
      );
    }
    this.sender.sendPush(target.socket, "file.end", {
      transferId: meta.transferId,
      ...(isRoomTransfer ? { roomId: meta.roomId } : {}),
      sha256: meta.sha256,
      ...(meta.senderPublicKeyBase64
        ? { senderPublicKeyBase64: meta.senderPublicKeyBase64 }
        : {}),
      ...(meta.authorSignatureBase64
        ? { authorSignatureBase64: meta.authorSignatureBase64 }
        : {}),
    });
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
    const plain = await this.readPlaintext(sender, request, senderKey);

    try {
      const plainText =
        plain === null ? request.payload : utf8Decoder.decode(plain);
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
      plain?.fill(0);
    }
  }

  private async deliverTextToRecipients(params: {
    sender: Session;
    recipients: Session[];
    request: RelayTextRequest;
    plain: Uint8Array | null;
    plainText: string;
    roomId?: string;
    timestamp?: number;
  }): Promise<string[]> {
    const { sender, recipients, request, plain, plainText, roomId, timestamp } =
      params;
    const delivered: string[] = [];

    for (const recipient of recipients) {
      if (request.mode === "INSECURE") {
        if (!recipient.isOpen()) {
          continue;
        }
        this.sender.sendPush(recipient.socket, "chat.message", {
          messageId: request.messageId,
          ...(roomId ? { roomId } : {}),
          from: sender.clientId,
          fromName: sender.name,
          mode: request.mode,
          nonce: null,
          seq: null,
          payload: request.payload,
          ...(timestamp !== undefined ? { timestamp } : {}),
        });
        this.logger.logRelayTraffic(
          sender.clientId,
          recipient.clientId,
          request.mode,
          plainText,
        );
        delivered.push(recipient.clientId);
        continue;
      }

      const recipientKey = recipient.aesKey;
      if (recipientKey === null) {
        continue;
      }

      const sent = await recipient.enqueueSend(async () => {
        if (!recipient.isOpen() || recipient.aesKey !== recipientKey || plain === null) {
          return false;
        }
        const encrypted = await encryptForSession({
          session: recipient,
          sessionKey: recipientKey,
          cipherEngine: this.cipherEngine,
          plainBytes: plain,
          buildAad: (outSeq) =>
            buildMessageAad({
              messageId: request.messageId,
              roomId: roomId ?? null,
              from: sender.clientId,
              mode: "SECURE",
              seq: outSeq,
            }),
        });
        const cipherPreview = bytesToHex(encrypted.cipherBytes.subarray(0, 16));
        this.sender.sendPush(recipient.socket, "chat.message", {
          messageId: request.messageId,
          ...(roomId ? { roomId } : {}),
          from: sender.clientId,
          fromName: sender.name,
          mode: request.mode,
          ...(roomId && request.aesEngine
            ? { aesEngine: request.aesEngine }
            : {}),
          nonce: encrypted.nonceBase64,
          seq: encrypted.seq,
          payload: encrypted.payloadBase64,
          ...(timestamp !== undefined ? { timestamp } : {}),
        });
        this.logger.logRelayTraffic(
          sender.clientId,
          recipient.clientId,
          request.mode,
          plainText,
          cipherPreview,
        );
        return true;
      });

      if (sent) {
        delivered.push(recipient.clientId);
      }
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
        "Korumalı odada şifresiz trafik gönderilemez.",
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

  /**
   * Returns `null` in INSECURE mode (raw `request.payload` is used directly), or authenticated
   * decrypted bytes in SECURE mode. Advances `sender.recvSeq` only after GCM verification succeeds.
   */
  private async readPlaintext(
    sender: Session,
    request: RelayTextRequest,
    senderKey: Uint8Array | null,
  ): Promise<Uint8Array | null> {
    if (senderKey === null) {
      if (request.nonce !== null) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          "INSECURE modda nonce null olmalıdır.",
        );
      }
      if (request.seq !== null && request.seq !== undefined) {
        throw new RelayError(
          "INVALID_PAYLOAD",
          "INSECURE modda seq null veya tanımsız olmalıdır.",
        );
      }
      return null;
    }

    if (
      request.seq === null ||
      request.seq === undefined ||
      !Number.isSafeInteger(request.seq) ||
      request.seq < 0
    ) {
      throw new RelayError(
        "INVALID_PAYLOAD",
        "SECURE modda negatif olmayan geçerli bir seq zorunludur.",
      );
    }

    const aad = buildMessageAad({
      messageId: request.messageId,
      roomId: request.roomId ?? null,
      from: sender.clientId,
      mode: "SECURE",
      seq: request.seq,
    });

    return decryptFromSession({
      session: sender,
      cipherEngine: this.cipherEngine,
      nonceBase64: request.nonce,
      seq: request.seq,
      payloadBase64: request.payload,
      aad,
      frameLabel: "mesaj",
    });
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
