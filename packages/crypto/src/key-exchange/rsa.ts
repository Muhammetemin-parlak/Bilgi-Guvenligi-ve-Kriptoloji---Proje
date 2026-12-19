import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";
import { getSubtleCrypto, randomBytes, toBufferSource } from "../common/bytes.ts";
import type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./types.ts";

const RSA_PARAMS = {
	name: "RSA-OAEP",
	modulusLength: 2048,
	publicExponent: new Uint8Array([0x01, 0x00, 0x01]), // 65537
	hash: "SHA-256",
} as const;

const SECRET_BYTES = 32; // İstemcinin ürettiği rastgele sır
const CIPHERTEXT_BYTES = 256; // RSA-2048 çıktısı her zaman 256 bayt

interface RsaServerState {
	readonly method: "RSA-2048";
	privateKey: CryptoKeyHandle;
}

interface RsaClientState {
	readonly method: "RSA-2048";
	secret: Uint8Array;
}

function asServerState(state: unknown): RsaServerState {
	if (
		typeof state !== "object" ||
		state === null ||
		(state as { method?: unknown }).method !== "RSA-2048" ||
		!("privateKey" in state) ||
		typeof (state as { privateKey?: unknown }).privateKey !== "object" ||
		(state as { privateKey?: unknown }).privateKey === null
	) {
		throw new Error("RSA: geçersiz sunucu durum nesnesi");
	}
	return state as RsaServerState;
}

function asClientState(state: unknown): RsaClientState {
	if (
		typeof state !== "object" ||
		state === null ||
		(state as { method?: unknown }).method !== "RSA-2048" ||
		!("secret" in state) ||
		!((state as { secret?: unknown }).secret instanceof Uint8Array)
	) {
		throw new Error("RSA: geçersiz istemci durum nesnesi");
	}
	return state as RsaClientState;
}

/**
 * RSA-2048 + OAEP (SHA-256, MGF1-SHA-256).
 *
 * Akış: sunucu açık anahtarını (SPKI DER) gönderir -> istemci 32 baytlık rastgele
 * sır üretip bu anahtarla şifreler (256 bayt) -> sunucu özel anahtarıyla açar.
 * Ham ortak sır = istemcinin ürettiği 32 bayt.
 */
export class RsaKeyExchange implements KeyExchangeStrategy {
	readonly method: KeyExchangeMethod = "RSA-2048";

	async initServer(): Promise<ServerInitResult> {
		const subtle = getSubtleCrypto();
		const pair = await subtle.generateKey(RSA_PARAMS, false, ["encrypt", "decrypt"]);
		const spki = new Uint8Array(await subtle.exportKey("spki", pair.publicKey));
		return {
			serverPublicKey: spki,
			state: { method: "RSA-2048", privateKey: pair.privateKey },
		};
	}

	async completeServer(clientPayload: Uint8Array, state: unknown): Promise<Uint8Array> {
		if (clientPayload.length !== CIPHERTEXT_BYTES) {
			throw new Error("RSA: şifreli sır tam 256 bayt olmalı");
		}
		const { privateKey } = asServerState(state);
		const plain = await getSubtleCrypto().decrypt(
			{ name: "RSA-OAEP" },
			privateKey,
			toBufferSource(clientPayload),
		);
		if (plain.byteLength !== SECRET_BYTES) {
			throw new Error("RSA: çözülen sır 32 bayt değil");
		}
		return new Uint8Array(plain);
	}

	async clientBegin(serverPublicKey: Uint8Array | null): Promise<ClientBeginResult> {
		if (serverPublicKey === null) {
			throw new Error("RSA: sunucunun açık anahtarı gerekli");
		}
		const subtle = getSubtleCrypto();
		const publicKey = await subtle.importKey(
			"spki",
			toBufferSource(serverPublicKey),
			{ name: "RSA-OAEP", hash: "SHA-256" },
			false,
			["encrypt"],
		);
		const secret = randomBytes(SECRET_BYTES);
		const encrypted = await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, secret);
		return {
			clientPayload: new Uint8Array(encrypted),
			state: { method: "RSA-2048", secret },
		};
	}

	async clientFinish(state: unknown, _serverPayload: Uint8Array | null): Promise<Uint8Array> {
		// RSA'da sunucudan dönen ek veri yok; sır istemcide zaten biliniyor.
		return asClientState(state).secret;
	}
}
