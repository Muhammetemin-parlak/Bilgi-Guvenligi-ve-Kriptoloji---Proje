import { AesDecryptError } from "@kripto/crypto";
import type { CipherEngine } from "@kripto/crypto";
import type { ErrorCode, SecurityMode } from "@kripto/protocol";
import type { Session } from "../store/session.ts";
import type { SessionStore } from "../store/session-store.ts";
import type { PacketSender } from "../transport/packet-sender.ts";
import type { ServerLogger } from "./server-logger.ts";
import { decodeBase64, encodeBase64, toHex } from "./base64.ts";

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
  /** Boş/null ise gönderen hariç tüm uygun istemcilere iletilir. */
  to?: string | null;
  mode: SecurityMode;
  /** SECURE: Base64 16 bayt; INSECURE: null. */
  iv: string | null;
  /** SECURE: Base64 şifreli metin; INSECURE: düz metin. */
  payload: string;
}

export interface RelayEngineDeps {
  sessionStore: SessionStore;
  cipherEngine: CipherEngine;
  sender: PacketSender;
  logger: ServerLogger;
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

  constructor(deps: RelayEngineDeps) {
    this.sessionStore = deps.sessionStore;
    this.cipherEngine = deps.cipherEngine;
    this.sender = deps.sender;
    this.logger = deps.logger;
  }

  /** Metin mesajını alıcılara iletir; teslim edilen istemci kimliklerini döner. */
  public async relayText(sender: Session, request: RelayTextRequest): Promise<string[]> {
    if (request.mode !== sender.mode) {
      throw new RelayError(
        "MODE_MISMATCH",
        `Mesaj modu (${request.mode}) oturum modu (${sender.mode}) ile uyuşmuyor.`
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

  private requireSenderKey(sender: Session): Uint8Array | null {
    if (sender.mode === "INSECURE") {
      return null;
    }
    if (!sender.isReady() || sender.aesKey === null) {
      throw new RelayError("HANDSHAKE_REQUIRED", "SECURE modda önce anahtar değişimi tamamlanmalıdır.");
    }
    return sender.aesKey;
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
