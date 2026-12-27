import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";
import { getSubtleCrypto, toBufferSource } from "../common/bytes.ts";
import { P256_PUBLIC_KEY_LENGTH_BYTES } from "../common/constants.ts";
import type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./types.ts";

const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const SHARED_SECRET_BITS = 256;

interface EcdhState {
	readonly method: "ECDH";
	privateKey: CryptoKeyHandle;
}

function asState(state: unknown): EcdhState {
	if (
		typeof state !== "object" ||
		state === null ||
		!("method" in state) ||
		(state as { method?: unknown }).method !== "ECDH" ||
		!("privateKey" in state) ||
		typeof (state as { privateKey?: unknown }).privateKey !== "object" ||
		(state as { privateKey?: unknown }).privateKey === null
	) {
		throw new Error("ECDH: geçersiz durum nesnesi");
	}
	return state as EcdhState;
}

async function generatePair(): Promise<{ state: EcdhState; publicRaw: Uint8Array }> {
	const subtle = getSubtleCrypto();
	const pair = await subtle.generateKey(CURVE, false, ["deriveBits"]);
	const publicRaw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
	return { state: { method: "ECDH", privateKey: pair.privateKey }, publicRaw };
}

async function deriveShared(
	privateKey: CryptoKeyHandle,
	peerPublicRaw: Uint8Array,
): Promise<Uint8Array> {
	if (peerPublicRaw.length !== P256_PUBLIC_KEY_LENGTH_BYTES || peerPublicRaw[0] !== 0x04) {
		throw new Error("ECDH: karşı tarafın açık anahtarı 65 baytlık sıkıştırılmamış nokta olmalı");
	}
	const subtle = getSubtleCrypto();
	// importKey, noktanın eğri üzerinde olmadığı durumlarda hata fırlatır (geçersiz eğri saldırısına karşı).
	const peerKey = await subtle.importKey("raw", toBufferSource(peerPublicRaw), CURVE, false, []);
	const bits = await subtle.deriveBits(
		{ name: "ECDH", public: peerKey },
		privateKey,
		SHARED_SECRET_BITS,
	);
	return new Uint8Array(bits);
}

/** ECDH — NIST P-256. Ağdaki veri: 65 baytlık sıkıştırılmamış nokta. */
export class EcdhKeyExchange implements KeyExchangeStrategy {
	readonly method: KeyExchangeMethod = "ECDH";

	async initServer(): Promise<ServerInitResult> {
		const { state, publicRaw } = await generatePair();
		return { serverPublicKey: publicRaw, state };
	}

	async completeServer(clientPayload: Uint8Array, state: unknown): Promise<Uint8Array> {
		return deriveShared(asState(state).privateKey, clientPayload);
	}

	async clientBegin(_serverPublicKey: Uint8Array | null): Promise<ClientBeginResult> {
		const { state, publicRaw } = await generatePair();
		return { clientPayload: publicRaw, state };
	}

	async clientFinish(state: unknown, serverPayload: Uint8Array | null): Promise<Uint8Array> {
		if (serverPayload === null) {
			throw new Error("ECDH: serverPayload gerekli");
		}
		return deriveShared(asState(state).privateKey, serverPayload);
	}
}
