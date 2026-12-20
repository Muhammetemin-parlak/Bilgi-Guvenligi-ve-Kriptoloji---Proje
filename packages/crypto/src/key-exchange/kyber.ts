import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./types.ts";

const PUBLIC_KEY_BYTES = 1184;
const CIPHERTEXT_BYTES = 1088;
const SHARED_SECRET_BYTES = 32;

interface KyberServerState {
	readonly method: "KYBER-768";
	secretKey: Uint8Array;
}

interface KyberClientState {
	readonly method: "KYBER-768";
	sharedSecret: Uint8Array;
}

function asServerState(state: unknown): KyberServerState {
	if (
		typeof state !== "object" ||
		state === null ||
		(state as { method?: unknown }).method !== "KYBER-768" ||
		!((state as { secretKey?: unknown }).secretKey instanceof Uint8Array)
	) {
		throw new Error("Kyber: geçersiz sunucu durum nesnesi");
	}
	return state as KyberServerState;
}

function asClientState(state: unknown): KyberClientState {
	if (
		typeof state !== "object" ||
		state === null ||
		(state as { method?: unknown }).method !== "KYBER-768" ||
		!((state as { sharedSecret?: unknown }).sharedSecret instanceof Uint8Array)
	) {
		throw new Error("Kyber: geçersiz istemci durum nesnesi");
	}
	return state as KyberClientState;
}

/**
 * ML-KEM-768 (Kyber, NIST FIPS 203) — kuantum bilgisayarlara dayanıklı anahtar kapsülleme.
 *
 * Akış: sunucu açık anahtar üretir (1184 B) -> istemci bu anahtarla "kapsüller":
 * hem 32 baytlık ortak sırrı hem onu saklayan kapsülü (1088 B) üretir ->
 * sunucu kapsülü gizli anahtarıyla "açar" (decapsulate) ve aynı sırrı bulur.
 */
export class KyberKeyExchange implements KeyExchangeStrategy {
	readonly method: KeyExchangeMethod = "KYBER-768";

	async initServer(): Promise<ServerInitResult> {
		const { publicKey, secretKey } = ml_kem768.keygen();
		return {
			serverPublicKey: publicKey,
			state: { method: "KYBER-768", secretKey },
		};
	}

	async completeServer(clientPayload: Uint8Array, state: unknown): Promise<Uint8Array> {
		if (clientPayload.length !== CIPHERTEXT_BYTES) {
			throw new Error("Kyber: kapsül tam 1088 bayt olmalı");
		}
		const { secretKey } = asServerState(state);
		// Dikkat: ML-KEM "örtük ret" kullanır. Kapsül bozuksa hata FIRLATMAZ,
		// bunun yerine tahmin edilemez sahte bir sır üretir (kapsül bozma saldırısına karşı).
		// Sonuç: iki tarafın anahtarı uyuşmaz ve ilk AES-GCM çözmede etiket doğrulaması başarısız olur
		// (DECRYPT_FAILED); sahte anahtarla şifreli veri hiçbir zaman düz metne çözülmez.
		return ml_kem768.decapsulate(clientPayload, secretKey);
	}

	async clientBegin(serverPublicKey: Uint8Array | null): Promise<ClientBeginResult> {
		if (serverPublicKey === null) {
			throw new Error("Kyber: sunucunun açık anahtarı gerekli");
		}
		if (serverPublicKey.length !== PUBLIC_KEY_BYTES) {
			throw new Error("Kyber: sunucu açık anahtarı tam 1184 bayt olmalı");
		}
		const { cipherText, sharedSecret } = ml_kem768.encapsulate(serverPublicKey);
		if (sharedSecret.length !== SHARED_SECRET_BYTES) {
			throw new Error("Kyber: ortak sır 32 bayt değil");
		}
		return {
			clientPayload: cipherText,
			state: { method: "KYBER-768", sharedSecret },
		};
	}

	async clientFinish(state: unknown, _serverPayload: Uint8Array | null): Promise<Uint8Array> {
		// Kyber'da sunucudan dönen ek veri yok; sır istemcide kapsüllenirken zaten üretildi.
		return asClientState(state).sharedSecret;
	}
}
