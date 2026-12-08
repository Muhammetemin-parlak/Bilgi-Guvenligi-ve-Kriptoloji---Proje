import { getDiffieHellman } from "node:crypto";
import { deriveAes128Key } from "../symmetric/kdf.ts";

export const DH_GROUP_NAME = "modp14"; // RFC 3526 2048-bit MODP Group

export class Dh2048KeyExchange {
  public readonly algorithm = "DH-2048" as const;
  private readonly dh: ReturnType<typeof getDiffieHellman>;

  constructor() {
    this.dh = getDiffieHellman(DH_GROUP_NAME);
    this.dh.generateKeys();
  }

  /**
   * RFC 3526 2048-bit asal modül (p) değerini Hex formatında döner.
   */
  public getPrimeHex(): string {
    return this.dh.getPrime("hex");
  }

  /**
   * Üreteç (g) değerini Hex formatında döner.
   */
  public getGeneratorHex(): string {
    return this.dh.getGenerator("hex");
  }

  /**
   * Karşı tarafa gönderilecek DH açık anahtarını Base64 formatında döner.
   */
  public getPublicKeyBase64(): string {
    return this.dh.getPublicKey("base64");
  }

  /**
   * Karşı tarafa gönderilecek DH açık anahtarını Hex formatında döner.
   */
  public getPublicKeyHex(): string {
    return this.dh.getPublicKey("hex");
  }

  /**
   * Karşı tarafın Base64 açık anahtarı ile 2048-bit DH ortak sırrını hesaplar.
   */
  public computeSharedSecret(peerPublicKeyBase64: string): Uint8Array {
    if (!peerPublicKeyBase64 || peerPublicKeyBase64.trim().length === 0) {
      throw new Error("Karşı tarafın DH-2048 açık anahtarı boş olamaz.");
    }

    const secret = this.dh.computeSecret(peerPublicKeyBase64, "base64");
    return new Uint8Array(secret);
  }

  /**
   * Ortak sırrı hesaplar ve HKDF-SHA256 ile doğrudan 16 baytlık AES-128 oturum anahtarı türetir.
   */
  public deriveSessionKey(peerPublicKeyBase64: string, salt?: Uint8Array): Uint8Array {
    const sharedSecret = this.computeSharedSecret(peerPublicKeyBase64);
    return deriveAes128Key(sharedSecret, salt);
  }
}

export function createDh2048Session(): Dh2048KeyExchange {
  return new Dh2048KeyExchange();
}