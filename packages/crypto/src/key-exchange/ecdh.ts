import { createECDH } from "node:crypto";
import { deriveAes128Key } from "../symmetric/kdf.ts";

export const ECDH_CURVE_NAME = "prime256v1";

export class EcdhKeyExchange {
  public readonly algorithm = "ECDH-P256" as const;
  private readonly ecdh: ReturnType<typeof createECDH>;

  constructor() {
    this.ecdh = createECDH(ECDH_CURVE_NAME);
    this.ecdh.generateKeys();
  }

  /**
   * Karşı tarafa gönderilecek açık anahtarı (public key) Base64 formatında döner.
   */
  public getPublicKeyBase64(): string {
    return this.ecdh.getPublicKey("base64");
  }

  /**
   * Karşı tarafa gönderilecek açık anahtarı Hex formatında döner.
   */
  public getPublicKeyHex(): string {
    return this.ecdh.getPublicKey("hex");
  }

  /**
   * Karşı tarafın Base64 açık anahtarı ile 32 baytlık ham ECDH ortak sırrını hesaplar.
   */
  public computeSharedSecret(peerPublicKeyBase64: string): Uint8Array {
    if (!peerPublicKeyBase64 || peerPublicKeyBase64.trim().length === 0) {
      throw new Error("Karşı tarafın ECDH açık anahtarı boş olamaz.");
    }

    const secret = this.ecdh.computeSecret(peerPublicKeyBase64, "base64");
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

export function createEcdhSession(): EcdhKeyExchange {
  return new EcdhKeyExchange();
}