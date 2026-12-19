import { gmul, INV_SBOX, RCON, SBOX } from "./aes-tables.ts";
import { assertByteLength } from "../common/bytes.ts";
import { AES_BLOCK_SIZE_BYTES, AES_KEY_LENGTH_BYTES } from "../common/constants.ts";

/**
 * Kütüphanesiz AES-128 blok şifreleme çekirdeği (FIPS-197).
 *
 * Durum (state) 16 baytlık bir dizidir ve SÜTUN öncelikli okunur:
 *   state[satır + 4 * sütun]
 * Yani blokun ilk 4 baytı birinci sütundur.
 */

export const AES_ROUNDS = 10;
export const ROUND_KEYS_BYTES = AES_BLOCK_SIZE_BYTES * (AES_ROUNDS + 1); // 176

/**
 * Anahtar genişletme: 16 baytlık anahtardan 11 adet 16 baytlık round anahtarı üretir.
 * Çıktı 176 bayttır; round r anahtarı [16*r, 16*r + 16) aralığındadır.
 */
export function expandKey(key: Uint8Array): Uint8Array {
	assertByteLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
	const w = new Uint8Array(ROUND_KEYS_BYTES);
	w.set(key);

	for (let i = 4; i < 4 * (AES_ROUNDS + 1); i++) {
		// önceki kelime (4 bayt)
		let t0 = w[4 * (i - 1)] as number;
		let t1 = w[4 * (i - 1) + 1] as number;
		let t2 = w[4 * (i - 1) + 2] as number;
		let t3 = w[4 * (i - 1) + 3] as number;

		if (i % 4 === 0) {
			// RotWord, SubWord, Rcon
			const rotated0 = t1;
			t1 = SBOX[t2] as number;
			t2 = SBOX[t3] as number;
			t3 = SBOX[t0] as number;
			t0 = (SBOX[rotated0] as number) ^ (RCON[i / 4 - 1] as number);
		}

		w[4 * i] = (w[4 * (i - 4)] as number) ^ t0;
		w[4 * i + 1] = (w[4 * (i - 4) + 1] as number) ^ t1;
		w[4 * i + 2] = (w[4 * (i - 4) + 2] as number) ^ t2;
		w[4 * i + 3] = (w[4 * (i - 4) + 3] as number) ^ t3;
	}
	return w;
}

function addRoundKey(state: Uint8Array, roundKeys: Uint8Array, round: number): void {
	for (let i = 0; i < 16; i++) {
		state[i] = (state[i] as number) ^ (roundKeys[16 * round + i] as number);
	}
}

function subBytes(state: Uint8Array): void {
	for (let i = 0; i < 16; i++) {
		state[i] = SBOX[state[i] as number] as number;
	}
}

function invSubBytes(state: Uint8Array): void {
	for (let i = 0; i < 16; i++) {
		state[i] = INV_SBOX[state[i] as number] as number;
	}
}

/** Satır r, r kadar sola döndürülür. */
function shiftRows(state: Uint8Array): void {
	const copy = Uint8Array.from(state);
	for (let r = 1; r < 4; r++) {
		for (let c = 0; c < 4; c++) {
			state[r + 4 * c] = copy[r + 4 * ((c + r) % 4)] as number;
		}
	}
}

/** Satır r, r kadar sağa döndürülür. */
function invShiftRows(state: Uint8Array): void {
	const copy = Uint8Array.from(state);
	for (let r = 1; r < 4; r++) {
		for (let c = 0; c < 4; c++) {
			state[r + 4 * ((c + r) % 4)] = copy[r + 4 * c] as number;
		}
	}
}

/** Her sütun, GF(2^8)'de sabit bir matrisle çarpılır: [2 3 1 1; 1 2 3 1; 1 1 2 3; 3 1 1 2]. */
function mixColumns(state: Uint8Array): void {
	for (let c = 0; c < 4; c++) {
		const a0 = state[4 * c] as number;
		const a1 = state[4 * c + 1] as number;
		const a2 = state[4 * c + 2] as number;
		const a3 = state[4 * c + 3] as number;
		state[4 * c] = gmul(a0, 2) ^ gmul(a1, 3) ^ a2 ^ a3;
		state[4 * c + 1] = a0 ^ gmul(a1, 2) ^ gmul(a2, 3) ^ a3;
		state[4 * c + 2] = a0 ^ a1 ^ gmul(a2, 2) ^ gmul(a3, 3);
		state[4 * c + 3] = gmul(a0, 3) ^ a1 ^ a2 ^ gmul(a3, 2);
	}
}

/** MixColumns'un tersi: [14 11 13 9; 9 14 11 13; 13 9 14 11; 11 13 9 14]. */
function invMixColumns(state: Uint8Array): void {
	for (let c = 0; c < 4; c++) {
		const a0 = state[4 * c] as number;
		const a1 = state[4 * c + 1] as number;
		const a2 = state[4 * c + 2] as number;
		const a3 = state[4 * c + 3] as number;
		state[4 * c] = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
		state[4 * c + 1] = gmul(a0, 9) ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
		state[4 * c + 2] = gmul(a0, 13) ^ gmul(a1, 9) ^ gmul(a2, 14) ^ gmul(a3, 11);
		state[4 * c + 3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9) ^ gmul(a3, 14);
	}
}

/** Tek bir 16 baytlık bloğu şifreler (ECB çekirdeği). `roundKeys` expandKey çıktısıdır. */
export function encryptBlock(block: Uint8Array, roundKeys: Uint8Array): Uint8Array {
	assertByteLength(block, AES_BLOCK_SIZE_BYTES, "AES bloğu");
	assertByteLength(roundKeys, ROUND_KEYS_BYTES, "Round anahtarları");
	const state = Uint8Array.from(block);

	addRoundKey(state, roundKeys, 0);
	for (let round = 1; round < AES_ROUNDS; round++) {
		subBytes(state);
		shiftRows(state);
		mixColumns(state);
		addRoundKey(state, roundKeys, round);
	}
	// Son round'da MixColumns yoktur.
	subBytes(state);
	shiftRows(state);
	addRoundKey(state, roundKeys, AES_ROUNDS);
	return state;
}

/** Tek bir 16 baytlık bloğu çözer. */
export function decryptBlock(block: Uint8Array, roundKeys: Uint8Array): Uint8Array {
	assertByteLength(block, AES_BLOCK_SIZE_BYTES, "AES bloğu");
	assertByteLength(roundKeys, ROUND_KEYS_BYTES, "Round anahtarları");
	const state = Uint8Array.from(block);

	addRoundKey(state, roundKeys, AES_ROUNDS);
	for (let round = AES_ROUNDS - 1; round >= 1; round--) {
		invShiftRows(state);
		invSubBytes(state);
		addRoundKey(state, roundKeys, round);
		invMixColumns(state);
	}
	invShiftRows(state);
	invSubBytes(state);
	addRoundKey(state, roundKeys, 0);
	return state;
}
