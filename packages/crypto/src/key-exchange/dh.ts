import { bigIntToBytes, bytesToBigInt, modPow, randomBytes } from "../common/bytes.ts";
import type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./types.ts";

/** RFC 3526 — 2048-bit MODP Group 14 asal sayısı p. */
export const DH_PRIME_HEX =
	"ffffffffffffffffc90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74" +
	"020bbea63b139b22514a08798e3404ddef9519b3cd3a431b302b0a6df25f1437" +
	"4fe1356d6d51c245e485b576625e7ec6f44c42e9a637ed6b0bff5cb6f406b7ed" +
	"ee386bfb5a899fa5ae9f24117c4b1fe649286651ece45b3dc2007cb8a163bf05" +
	"98da48361c55d39a69163fa8fd24cf5f83655d23dca3ad961c62f356208552bb" +
	"9ed529077096966d670c354e4abc9804f1746c08ca18217c32905e462e36ce3b" +
	"e39e772c180e86039b2783a2ec07a28fb5c55df06f4c52c9de2bcbf695581718" +
	"3995497cea956ae515d2261898fa051015728e5a8aacaa68ffffffffffffffff";

const P = BigInt(`0x${DH_PRIME_HEX}`);
const G = 2n;
const FIELD_BYTES = 256; // 2048 bit
const PRIVATE_EXPONENT_BYTES = 32; // 256 bit gizli üs (2048-bit grup için yeterli)

interface DhState {
	readonly method: "DH-2048";
	privateExponent: bigint;
}

function asState(state: unknown): DhState {
	if (
		typeof state !== "object" ||
		state === null ||
		(state as { method?: unknown }).method !== "DH-2048" ||
		typeof (state as { privateExponent?: unknown }).privateExponent !== "bigint"
	) {
		throw new Error("DH: geçersiz durum nesnesi");
	}
	return state as DhState;
}

function generatePair(): { state: DhState; publicBytes: Uint8Array } {
	let x = 0n;
	while (x < 2n) {
		x = bytesToBigInt(randomBytes(PRIVATE_EXPONENT_BYTES));
	}
	const y = modPow(G, x, P);
	return {
		state: { method: "DH-2048", privateExponent: x },
		publicBytes: bigIntToBytes(y, FIELD_BYTES),
	};
}

function deriveShared(privateExponent: bigint, peerPublicBytes: Uint8Array): Uint8Array {
	if (peerPublicBytes.length !== FIELD_BYTES) {
		throw new Error("DH: karşı tarafın açık değeri tam 256 bayt olmalı");
	}
	const y = bytesToBigInt(peerPublicBytes);
	// 1 < y < p-1 olmalı; aksi halde ortak sır 0/1/-1 gibi tahmin edilebilir değerlere düşer.
	if (y <= 1n || y >= P - 1n) {
		throw new Error("DH: karşı tarafın açık değeri geçersiz aralıkta");
	}
	return bigIntToBytes(modPow(y, privateExponent, P), FIELD_BYTES);
}

/** Diffie-Hellman — RFC 3526 Group 14 (g=2). Ağdaki veri: 256 bayt big-endian. */
export class DhKeyExchange implements KeyExchangeStrategy {
	readonly method: KeyExchangeMethod = "DH-2048";

	async initServer(): Promise<ServerInitResult> {
		const { state, publicBytes } = generatePair();
		return { serverPublicKey: publicBytes, state };
	}

	async completeServer(clientPayload: Uint8Array, state: unknown): Promise<Uint8Array> {
		return deriveShared(asState(state).privateExponent, clientPayload);
	}

	async clientBegin(_serverPublicKey: Uint8Array | null): Promise<ClientBeginResult> {
		const { state, publicBytes } = generatePair();
		return { clientPayload: publicBytes, state };
	}

	async clientFinish(state: unknown, serverPayload: Uint8Array | null): Promise<Uint8Array> {
		if (serverPayload === null) {
			throw new Error("DH: serverPayload gerekli");
		}
		return deriveShared(asState(state).privateExponent, serverPayload);
	}
}
