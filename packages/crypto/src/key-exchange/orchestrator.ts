import { DhKeyExchange } from "./dh.ts";
import { EcdhKeyExchange } from "./ecdh.ts";
import { deriveAesKey } from "./hkdf.ts";
import { KyberKeyExchange } from "./kyber.ts";
import { RsaKeyExchange } from "./rsa.ts";
import type { KeyExchangeMethod, KeyExchangeStrategy, ServerInitResult } from "./types.ts";

/**
 * 4 anahtar dağıtım yöntemini tek kapıdan yönetir.
 * Sunucu (HandshakeController) yöntem adına göre doğru sınıfı kendisi seçmek yerine
 * bu sınıfı çağırır; yeni bir yöntem eklemek sadece kayıt listesini değiştirir.
 */
export class KeyExchangeOrchestrator {
	private readonly strategies = new Map<KeyExchangeMethod, KeyExchangeStrategy>();

	constructor(
		strategies: KeyExchangeStrategy[] = [
			new RsaKeyExchange(),
			new DhKeyExchange(),
			new EcdhKeyExchange(),
			new KyberKeyExchange(),
		],
	) {
		for (const strategy of strategies) {
			this.strategies.set(strategy.method, strategy);
		}
	}

	supportedMethods(): KeyExchangeMethod[] {
		return [...this.strategies.keys()];
	}

	/**
	 * RSA ve Kyber "2 tur" çalışır: önce sunucu açık anahtarını gönderir (handshake.server-key).
	 * ECDH ve DH "1 tur" çalışır: istemci ilk mesajı yollar (handshake.complete).
	 */
	requiresServerKeyRound(method: KeyExchangeMethod): boolean {
		return method === "RSA-2048" || method === "KYBER-768";
	}

	/** İstemci tarafı (apps/client ve testler) için yöntemin sınıfını verir. */
	getStrategy(method: KeyExchangeMethod): KeyExchangeStrategy {
		const strategy = this.strategies.get(method);
		if (strategy === undefined) {
			throw new Error(`Desteklenmeyen anahtar değişimi yöntemi: ${String(method)}`);
		}
		return strategy;
	}

	async initServer(method: KeyExchangeMethod): Promise<ServerInitResult> {
		return this.getStrategy(method).initServer();
	}

	async completeServer(
		method: KeyExchangeMethod,
		clientPayload: Uint8Array,
		state: unknown,
	): Promise<Uint8Array> {
		return this.getStrategy(method).completeServer(clientPayload, state);
	}

	/**
	 * Ham ortak sırdan 16 baytlık AES-128-GCM anahtarı türetir (HKDF-SHA256).
	 * `salt` = clientNonce||serverNonce (64 ham bayt), `info` = protokolün `buildHkdfInfo(method, clientId)` çıktısı.
	 */
	async deriveAesKey(
		rawSecret: Uint8Array,
		salt: Uint8Array,
		info: string | Uint8Array,
	): Promise<Uint8Array> {
		return deriveAesKey(rawSecret, salt, info);
	}
}
