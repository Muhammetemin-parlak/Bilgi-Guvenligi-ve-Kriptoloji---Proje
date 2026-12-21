import type { KeyExchangeMethod } from "@kripto/protocol";

export type { KeyExchangeMethod };

export interface ServerInitResult {
	/** Ağa giden sunucu açık değeri (ECDH: 65 B, DH: 256 B, RSA: SPKI DER, Kyber: 1184 B). */
	serverPublicKey: Uint8Array;
	/** Sunucuda kalan gizli durum (özel anahtar vb.). Ağa ASLA gönderilmez. */
	state: unknown;
}

export interface ClientBeginResult {
	/** Ağa giden istemci verisi (`handshake.complete` içindeki `clientPayload`). */
	clientPayload: Uint8Array;
	/** İstemcide kalan gizli durum. Ağa ASLA gönderilmez. */
	state: unknown;
}

/**
 * Dört anahtar dağıtım yönteminin ortak arayüzü.
 * Her yöntem sonunda iki tarafta da AYNI ham sırrı (rawSecret) üretir;
 * bu sır HKDF ile 16 baytlık AES anahtarına dönüştürülür (bkz. hkdf.ts).
 */
export interface KeyExchangeStrategy {
	readonly method: KeyExchangeMethod;

	// ---- Sunucu tarafı (HandshakeController kullanır) ----
	initServer(): Promise<ServerInitResult>;
	completeServer(clientPayload: Uint8Array, state: unknown): Promise<Uint8Array>;

	// ---- İstemci tarafı (apps/client ve testler kullanır) ----
	/** RSA/Kyber: sunucunun açık anahtarı verilir. ECDH/DH: null verilir. */
	clientBegin(serverPublicKey: Uint8Array | null): Promise<ClientBeginResult>;
	/** ECDH/DH: sunucunun yanıtındaki serverPayload verilir. RSA/Kyber: null. */
	clientFinish(state: unknown, serverPayload: Uint8Array | null): Promise<Uint8Array>;
}
