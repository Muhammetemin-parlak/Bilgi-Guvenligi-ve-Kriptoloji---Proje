import { AesDecryptError } from "@kripto/crypto";
import type { CipherEngine } from "@kripto/crypto";
import type { AesEngine, ErrorCode, SecurityMode } from "@kripto/protocol";
import type { RoomStore, ServerRoom } from "../store/room-store.ts";
import type { Session } from "../store/session.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import { decodeBase64, encodeBase64, toHex } from "./base64.ts";
import type { ServerLogger } from "./server-logger.ts";

/** Protokoldeki hata koduyla birlikte fırlatılan hata; controller bunu `replyError`'a çevirir. */
export class RelayError extends Error {
  public readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "RelayError";
    this.code = code;
  }
}

export interface RelayTextRequest {
  messageId: string;
  /** Varsa mesaj yalnızca bu odadaki üyelere iletilir. */
  roomId?: string | null;
  /** Boş/null ise gönderen hariç tüm uygun istemcilere iletilir. */
  to?: string | null;
  mode: SecurityMode;
  aesEngine?: AesEngine;
  /** SECURE: Base64 16 bayt; INSECURE: null. */
  iv: string | null;
  /** SECURE: Base64 şifreli metin; INSECURE: düz metin. */
  payload: string;
}

/** Aktarılan dosyanın değişmeyen bilgileri (file.start verisi). */
export interface FileTransferMeta {
  transferId: string;
  roomId?: string | null;
  /** Boş/null ise gönderen hariç tüm uygun istemcilere duyurulur. */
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

const WS_OPEN = 1;
const IV_BYTES = 16;

function isOpen(session: Session): boolean {
  return session.socket.readyState === WS_OPEN;
}

/**
 * Mesaj aktarım motoru (sınıf diyagramındaki `RelayEngine`).
 *
 * SECURE modda "atlamalı (hop-by-hop)" şifreleme yapar: mesajı GÖNDERENİN anahtarıyla çözer
 * (sunucu düz metni görüp loglar), sonra HER ALICI için ALICININ anahtarı + yeni rastgele IV ile
 * yeniden şifreleyip iletir. Böylece iki istemci hiçbir zaman birbirinin anahtarını bilmez.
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

  /** Metin mesajını alıcılara iletir; teslim edilen istemci kimliklerini döner. */
  public async relayText(sender: Session, request: RelayTextRequest): Promise<string[]> {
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
    const plain = this.readPlaintext(request, senderKey);
    const plainText = request.mode === "INSECURE" ? request.payload : new TextDecoder().decode(plain);

    const delivered: string[] = [];
    for (const recipient of recipients) {
      let outIv: string | null = null;
      let outPayload = request.payload;
      let cipherPreview: string | undefined;

      if (request.mode === "SECURE") {
        const iv = this.cipherEngine.generateIv(); // her alıcı ve her mesaj için yeni IV
        const cipher = this.cipherEngine.encrypt(plain, recipient.aesKey as Uint8Array, iv);
        outIv = encodeBase64(iv);
        outPayload = encodeBase64(cipher);
        cipherPreview = toHex(cipher.subarray(0, 16));
      }

      this.sender.sendPush(recipient.socket, "chat.message", {
        messageId: request.messageId,
        from: sender.clientId,
        fromName: sender.name,
        mode: request.mode,
        iv: outIv,
        payload: outPayload,
      });
      this.logger.logRelayTraffic(sender.clientId, recipient.clientId, request.mode, plainText, cipherPreview);
      delivered.push(recipient.clientId);
    }

    plain.fill(0);
    return delivered;
  }

  /** Alıcının "mesajı aldım/okudum" bildirimini asıl göndericiye iletir (`message.ack` push). */
  public async relayAck(sender: Session, targetClientId: string, refId: string): Promise<void> {
    const target = this.sessionStore.get(targetClientId);
    if (!target || target.clientId === sender.clientId || !isOpen(target)) {
      throw new RelayError("TARGET_NOT_FOUND", `Hedef istemci bulunamadı: ${targetClientId}`);
    }
    this.sender.sendPush(target.socket, "message.ack", {
      messageId: refId,
      from: sender.clientId,
    });
  }

  /** Alıcıları önceden doğrular (örn. file.start sırasında); uygun alıcı yoksa RelayError fırlatır. */
  public findRecipients(sender: Session, to: string | null | undefined): Session[] {
    return this.resolveRecipients(sender, to);
  }

  /** Oda içinde dosya yükleme başlatma izni ve mod politikasını doğrular. */
  public assertRoomTransferAllowed(
    sender: Session,
    roomId: string,
    mode: SecurityMode,
  ): void {
    const room = this.requireRoomMembership(sender.clientId, roomId);
    this.assertRoomModePolicy(sender, room, mode);
  }

  /** İndirme isteyen kullanıcının oda dosyasına erişim yetkisi olup olmadığını döner. */
  public canAccessRoomTransfer(clientId: string, roomId: string): boolean {
    const room = this.roomStore?.getRoom(roomId);
    if (!room) {
      return false;
    }
    return !room.bannedClientIds.has(clientId) && room.memberIds.has(clientId);
  }

  /** Dosya doğrulanıp kaydedilince alıcılara `file.available` push'u yollar; bildirilen kimlikleri döner. */
  public async notifyFileReady(sender: Session, meta: FileTransferMeta): Promise<string[]> {
    if (meta.roomId) {
      const room = this.requireRoomMembership(sender.clientId, meta.roomId);
      const recipients = this.resolveRoomRecipients(sender.clientId, room, false);
      const timestamp = meta.timestamp ?? Date.now();
      this.roomStore?.appendTransfer(meta.roomId, {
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
      });
      for (const recipient of recipients) {
        this.sender.sendPush(recipient.socket, "file.available", {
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
        });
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
   * Kayıtlı dosyayı 64 KiB dilimlerle alıcıya akıtır: file.start, file.chunk (0..N-1), file.end push'ları.
   * SECURE modda her dilim ALICININ anahtarı ve yeni bir IV ile şifrelenir (sunucudaki dosya düz durur).
   */
  public async streamFileToClient(
    target: Session,
    meta: FileTransferMeta,
    chunks: AsyncIterable<Uint8Array>,
  ): Promise<void> {
    if (!isOpen(target)) {
      throw new RelayError("TARGET_NOT_FOUND", `Hedef istemci bağlı değil: ${target.clientId}`);
    }

    const isRoomTransfer = Boolean(meta.roomId);
    if (!isRoomTransfer && target.mode !== meta.mode) {
      throw new RelayError("MODE_MISMATCH", "İstemci modu dosyanın modu ile uyuşmuyor.");
    }
    const key =
      meta.mode === "INSECURE" ? null : this.requireAesKey(target);

    if (isRoomTransfer) {
      this.sender.sendPush(target.socket, "file.start", {
        transferId: meta.transferId,
        roomId: meta.roomId,
        to: target.clientId,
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
      });
    } else {
      this.sender.sendPush(target.socket, "file.start", {
        transferId: meta.transferId,
        to: target.clientId,
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        totalChunks: meta.totalChunks,
        sha256: meta.sha256,
        mode: meta.mode,
      });
    }

    let index = 0;
    let cipherPreview: string | undefined;
    for await (const plain of chunks) {
      if (!isOpen(target)) {
        throw new RelayError("TARGET_NOT_FOUND", `Hedef istemci akış sırasında ayrıldı: ${target.clientId}`);
      }
      let iv: string | null = null;
      let payload: string;
      if (key === null) {
        payload = encodeBase64(plain);
      } else {
        const ivBytes = this.cipherEngine.generateIv();
        const cipher = this.cipherEngine.encrypt(plain, key, ivBytes);
        iv = encodeBase64(ivBytes);
        payload = encodeBase64(cipher);
        cipherPreview ??= toHex(cipher.subarray(0, 16));
      }
      this.sender.sendPush(
        target.socket,
        "file.chunk",
        isRoomTransfer
          ? {
              transferId: meta.transferId,
              roomId: meta.roomId,
              chunkIndex: index,
              iv,
              payload,
            }
          : {
              transferId: meta.transferId,
              chunkIndex: index,
              iv,
              payload,
            },
      );
      index += 1;
    }

    if (index !== meta.totalChunks) {
      throw new Error(`Dosya ${index} dilim üretti, beklenen ${meta.totalChunks}.`);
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
    const plain = this.readPlaintext(request, senderKey);
    const plainText =
      request.mode === "INSECURE"
        ? request.payload
        : new TextDecoder().decode(plain);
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

    const delivered: string[] = [];
    for (const recipient of recipients) {
      let outIv: string | null = null;
      let outPayload = request.payload;
      let cipherPreview: string | undefined;

      if (request.mode === "SECURE") {
        const iv = this.cipherEngine.generateIv();
        const cipher = this.cipherEngine.encrypt(
          plain,
          recipient.aesKey as Uint8Array,
          iv,
        );
        outIv = encodeBase64(iv);
        outPayload = encodeBase64(cipher);
        cipherPreview = toHex(cipher.subarray(0, 16));
      }

      this.sender.sendPush(recipient.socket, "chat.message", {
        messageId: request.messageId,
        roomId,
        from: sender.clientId,
        fromName: sender.name,
        mode: request.mode,
        ...(request.mode === "SECURE" && request.aesEngine
          ? { aesEngine: request.aesEngine }
          : {}),
        iv: outIv,
        payload: outPayload,
        timestamp,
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

    plain.fill(0);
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
      if (!session || !isOpen(session)) {
        continue;
      }
      if (
        requireSecureKey &&
        (session.aesKey === null || session.aesKey.byteLength !== 16)
      ) {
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
    if (session.aesKey === null || session.aesKey.byteLength !== 16) {
      throw new RelayError(
        "HANDSHAKE_REQUIRED",
        "SECURE modda önce anahtar değişimi tamamlanmalıdır.",
      );
    }
    return session.aesKey;
  }

  /** Düz metni (bayt) döner: INSECURE'de payload'ın UTF-8'i, SECURE'de gönderenin anahtarıyla çözülmüşü. */
  private readPlaintext(request: RelayTextRequest, senderKey: Uint8Array | null): Uint8Array {
    if (senderKey === null) {
      if (request.iv !== null) {
        throw new RelayError("INVALID_PAYLOAD", "INSECURE modda iv null olmalıdır.");
      }
      return new TextEncoder().encode(request.payload);
    }

    const iv = request.iv === null ? null : decodeBase64(request.iv);
    const cipher = decodeBase64(request.payload);
    if (iv === null || iv.length !== IV_BYTES || cipher === null || cipher.length === 0) {
      throw new RelayError("INVALID_PAYLOAD", "iv (16 bayt) ve payload geçerli Base64 olmalıdır.");
    }
    try {
      return this.cipherEngine.decrypt(cipher, senderKey, iv);
    } catch (error) {
      if (error instanceof AesDecryptError) {
        throw new RelayError("DECRYPT_FAILED", "Mesaj gönderenin anahtarıyla çözülemedi.");
      }
      throw error;
    }
  }

  /** Alıcıları belirler; yalnızca aynı modda ve hazır (anahtarı kurulmuş) açık bağlantılar uygundur. */
  private resolveRecipients(sender: Session, to: string | null | undefined): Session[] {
    if (to !== undefined && to !== null && to !== "") {
      const target = this.sessionStore.get(to);
      if (!target || target.clientId === sender.clientId || !isOpen(target)) {
        throw new RelayError("TARGET_NOT_FOUND", `Hedef istemci bulunamadı: ${to}`);
      }
      if (target.mode !== sender.mode || !target.isReady()) {
        throw new RelayError("MODE_MISMATCH", "Hedef istemci aynı güvenlik modunda ve hazır değil.");
      }
      return [target];
    }

    const others = this.sessionStore.getOtherClients(sender.clientId).filter(isOpen);
    if (others.length === 0) {
      throw new RelayError("TARGET_NOT_FOUND", "Mesajın iletileceği başka bir istemci bağlı değil.");
    }
    const eligible = others.filter((s) => s.mode === sender.mode && s.isReady());
    if (eligible.length === 0) {
      throw new RelayError("MODE_MISMATCH", "Diğer istemciler aynı güvenlik modunda değil.");
    }
    return eligible;
  }
}
