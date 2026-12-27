import { encryptBlock, expandKey } from "./aes.ts";
import { AesDecryptError } from "./errors.ts";
import { assertByteLength, constantTimeEqual } from "../common/bytes.ts";
import {
	AES_BLOCK_SIZE_BYTES,
	AES_GCM_NONCE_LENGTH_BYTES,
	AES_GCM_TAG_LENGTH_BYTES,
	AES_KEY_LENGTH_BYTES,
} from "../common/constants.ts";

/**
 * Kütüphanesiz AES-128-GCM (NIST SP 800-38D), yalnızca bu projenin blok çekirdeği (aes.ts) üzerine kurulur.
 *
 *   H   = E_K(0^128)                              (GHASH anahtarı)
 *   J0  = nonce(96 bit) || 0x00000001             (12 baytlık nonce için)
 *   C   = P  XOR  CTR keystream, sayaç J0+1'den başlar (CTR modu)
 *   S   = GHASH_H(A || pad || C || pad || [len(A)]64 || [len(C)]64)
 *   T   = E_K(J0) XOR S                           (16 baytlık etiket)
 *
 * Çıktı biçimi (wire): ciphertext || tag  (taşıyıcı `payload` alanı).
 */

/** GF(2^128) indirgeme polinomu x^128 + x^7 + x^2 + x + 1; en anlamlı sözcükte 0xE1000000. */
const REDUCTION_TOP_WORD = 0xe1000000 | 0;

/** 2^32 - 2 blok: bundan fazlasında 32 bitlik sayaç döner ve anahtar akışı tekrarlanır. */
const MAX_GCM_BLOCKS = 0xffff_fffe;

function toWords(block: Uint8Array): Uint32Array {
	const words = new Uint32Array(4);
	for (let j = 0; j < 4; j += 1) {
		words[j] =
			(((block[4 * j] as number) << 24) |
				((block[4 * j + 1] as number) << 16) |
				((block[4 * j + 2] as number) << 8) |
				(block[4 * j + 3] as number)) >>>
			0;
	}
	return words;
}

function wordsToBytes(words: Uint32Array): Uint8Array {
	const out = new Uint8Array(16);
	for (let j = 0; j < 4; j += 1) {
		const word = words[j] as number;
		out[4 * j] = word >>> 24;
		out[4 * j + 1] = (word >>> 16) & 0xff;
		out[4 * j + 2] = (word >>> 8) & 0xff;
		out[4 * j + 3] = word & 0xff;
	}
	return out;
}

/**
 * x := x · h, GF(2^128) üzerinde çarpma (SP 800-38D §6.3, Algorithm 1).
 * Bitler en anlamlıdan başlayarak okunur; dallanma yerine maske kullanılır (veriye bağlı dallanma yok).
 */
function gfMultiply(x: Uint32Array, h: Uint32Array): void {
	let z0 = 0;
	let z1 = 0;
	let z2 = 0;
	let z3 = 0;
	let v0 = h[0] as number;
	let v1 = h[1] as number;
	let v2 = h[2] as number;
	let v3 = h[3] as number;

	for (let i = 0; i < 128; i += 1) {
		const xWord = x[i >>> 5] as number;
		const bitMask = -((xWord >>> (31 - (i & 31))) & 1); // 0 ya da 0xFFFFFFFF
		z0 ^= v0 & bitMask;
		z1 ^= v1 & bitMask;
		z2 ^= v2 & bitMask;
		z3 ^= v3 & bitMask;

		const lsbMask = -(v3 & 1);
		v3 = (v3 >>> 1) | (v2 << 31);
		v2 = (v2 >>> 1) | (v1 << 31);
		v1 = (v1 >>> 1) | (v0 << 31);
		v0 = (v0 >>> 1) ^ (REDUCTION_TOP_WORD & lsbMask);
	}
	x[0] = z0;
	x[1] = z1;
	x[2] = z2;
	x[3] = z3;
}

/** `data`yı 16 baytlık bloklara böler (son blok sıfırla doldurulur) ve GHASH durumuna katar. */
function ghashAbsorb(state: Uint32Array, h: Uint32Array, data: Uint8Array): void {
	for (let offset = 0; offset < data.length; offset += AES_BLOCK_SIZE_BYTES) {
		const available = Math.min(AES_BLOCK_SIZE_BYTES, data.length - offset);
		for (let j = 0; j < 4; j += 1) {
			let word = 0;
			for (let k = 0; k < 4; k += 1) {
				const index = 4 * j + k;
				word = (word << 8) | (index < available ? (data[offset + index] as number) : 0);
			}
			state[j] = (state[j] as number) ^ word;
		}
		gfMultiply(state, h);
	}
}

function ghash(h: Uint32Array, aad: Uint8Array, ciphertext: Uint8Array): Uint8Array {
	const state = new Uint32Array(4);
	ghashAbsorb(state, h, aad);
	ghashAbsorb(state, h, ciphertext);

	// Uzunluk bloğu: [len(A) bit]64 || [len(C) bit]64 (büyük bayt sıralı)
	const aadBits = aad.length * 8;
	const cipherBits = ciphertext.length * 8;
	state[0] = (state[0] as number) ^ Math.floor(aadBits / 0x1_0000_0000);
	state[1] = (state[1] as number) ^ (aadBits >>> 0);
	state[2] = (state[2] as number) ^ Math.floor(cipherBits / 0x1_0000_0000);
	state[3] = (state[3] as number) ^ (cipherBits >>> 0);
	gfMultiply(state, h);
	return wordsToBytes(state);
}

/** CTR modu: sayaç bloğu = nonce || 32 bit büyük bayt sıralı sayaç. */
function ctrTransform(
	data: Uint8Array,
	roundKeys: Uint8Array,
	nonce: Uint8Array,
	firstCounter: number,
): Uint8Array {
	const out = new Uint8Array(data.length);
	const counterBlock = new Uint8Array(AES_BLOCK_SIZE_BYTES);
	counterBlock.set(nonce, 0);
	let counter = firstCounter >>> 0;

	for (let offset = 0; offset < data.length; offset += AES_BLOCK_SIZE_BYTES) {
		counterBlock[12] = counter >>> 24;
		counterBlock[13] = (counter >>> 16) & 0xff;
		counterBlock[14] = (counter >>> 8) & 0xff;
		counterBlock[15] = counter & 0xff;
		const keystream = encryptBlock(counterBlock, roundKeys);
		const n = Math.min(AES_BLOCK_SIZE_BYTES, data.length - offset);
		for (let i = 0; i < n; i += 1) {
			out[offset + i] = (data[offset + i] as number) ^ (keystream[i] as number);
		}
		counter = (counter + 1) >>> 0;
	}
	return out;
}

function computeTag(
	roundKeys: Uint8Array,
	h: Uint32Array,
	nonce: Uint8Array,
	aad: Uint8Array,
	ciphertext: Uint8Array,
): Uint8Array {
	const j0 = new Uint8Array(AES_BLOCK_SIZE_BYTES);
	j0.set(nonce, 0);
	j0[15] = 1;
	const mask = encryptBlock(j0, roundKeys);
	const s = ghash(h, aad, ciphertext);
	const tag = new Uint8Array(AES_GCM_TAG_LENGTH_BYTES);
	for (let i = 0; i < AES_GCM_TAG_LENGTH_BYTES; i += 1) {
		tag[i] = (mask[i] as number) ^ (s[i] as number);
	}
	return tag;
}

function ghashKey(roundKeys: Uint8Array): Uint32Array {
	return toWords(encryptBlock(new Uint8Array(AES_BLOCK_SIZE_BYTES), roundKeys));
}

/** AES-128-GCM şifreleme. Dönen değer: ciphertext || 16 baytlık etiket. */
export function aesGcmEncrypt(
	plain: Uint8Array,
	key: Uint8Array,
	nonce: Uint8Array,
	aad: Uint8Array,
): Uint8Array {
	assertByteLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
	assertByteLength(nonce, AES_GCM_NONCE_LENGTH_BYTES, "GCM nonce'u");
	if (Math.ceil(plain.length / AES_BLOCK_SIZE_BYTES) > MAX_GCM_BLOCKS) {
		throw new RangeError("GCM ile tek seferde şifrelenebilecek en büyük boyut aşıldı");
	}

	const roundKeys = expandKey(key);
	const ciphertext = ctrTransform(plain, roundKeys, nonce, 2);
	const tag = computeTag(roundKeys, ghashKey(roundKeys), nonce, aad, ciphertext);

	const sealed = new Uint8Array(ciphertext.length + AES_GCM_TAG_LENGTH_BYTES);
	sealed.set(ciphertext, 0);
	sealed.set(tag, ciphertext.length);
	return sealed;
}

/**
 * AES-128-GCM çözme. Girdi: ciphertext || 16 baytlık etiket.
 * Etiket ÖNCE doğrulanır (sabit zamanlı); doğrulanmadan hiçbir düz metin üretilmez.
 * Her tür hata `AesDecryptError` (DECRYPT_FAILED) olarak döner.
 */
export function aesGcmDecrypt(
	sealed: Uint8Array,
	key: Uint8Array,
	nonce: Uint8Array,
	aad: Uint8Array,
): Uint8Array {
	if (key.length !== AES_KEY_LENGTH_BYTES) {
		throw new AesDecryptError(
			`AES-128 anahtarı tam ${AES_KEY_LENGTH_BYTES} bayt olmalı (gelen: ${key.length})`,
		);
	}
	if (nonce.length !== AES_GCM_NONCE_LENGTH_BYTES) {
		throw new AesDecryptError(
			`GCM nonce'u tam ${AES_GCM_NONCE_LENGTH_BYTES} bayt olmalı (gelen: ${nonce.length})`,
		);
	}
	if (sealed.length < AES_GCM_TAG_LENGTH_BYTES) {
		throw new AesDecryptError("Şifreli veri en az 16 baytlık kimlik doğrulama etiketini içermeli");
	}

	const ciphertext = sealed.subarray(0, sealed.length - AES_GCM_TAG_LENGTH_BYTES);
	const receivedTag = sealed.subarray(sealed.length - AES_GCM_TAG_LENGTH_BYTES);

	const roundKeys = expandKey(key);
	const expectedTag = computeTag(roundKeys, ghashKey(roundKeys), nonce, aad, ciphertext);
	if (!constantTimeEqual(expectedTag, receivedTag)) {
		throw new AesDecryptError("GCM kimlik doğrulama etiketi geçersiz");
	}
	return ctrTransform(ciphertext, roundKeys, nonce, 2);
}
