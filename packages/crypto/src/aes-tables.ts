/**
 * AES için GF(2^8) aritmetiği ve S-box tabloları.
 *
 * AES'in bütün bayt işlemleri, indirgenemez polinom m(x) = x^8 + x^4 + x^3 + x + 1
 * (0x11b) ile tanımlı 256 elemanlı sonlu cisimde yapılır. Burada S-box'ı hazır
 * tablo olarak yapıştırmak yerine tanımından (çarpımsal ters + afin dönüşüm) üretiyoruz.
 */

/** GF(2^8)'de x ile çarpma: bir bit sola kaydır, taşma olursa 0x1b ile XOR'la. */
export function xtime(a: number): number {
	return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
}

/** GF(2^8)'de çarpma (Rus köylüsü / kaydır-ve-topla yöntemi). */
export function gmul(a: number, b: number): number {
	let product = 0;
	let x = a;
	let y = b;
	for (let i = 0; i < 8; i++) {
		if (y & 1) {
			product ^= x;
		}
		x = xtime(x);
		y >>= 1;
	}
	return product;
}

function rotl8(value: number, shift: number): number {
	return ((value << shift) | (value >> (8 - shift))) & 0xff;
}

function buildSboxes(): { sbox: Uint8Array; invSbox: Uint8Array } {
	// 1) Çarpımsal ters: gmul(x, inv) = 1 olan inv (0'ın tersi tanım gereği 0 alınır).
	const inverse = new Uint8Array(256);
	for (let x = 1; x < 256; x++) {
		for (let y = 1; y < 256; y++) {
			if (gmul(x, y) === 1) {
				inverse[x] = y;
				break;
			}
		}
	}

	// 2) Afin dönüşüm: s = b ^ rotl(b,1) ^ rotl(b,2) ^ rotl(b,3) ^ rotl(b,4) ^ 0x63
	const sbox = new Uint8Array(256);
	const invSbox = new Uint8Array(256);
	for (let x = 0; x < 256; x++) {
		const b = inverse[x] as number;
		const s = b ^ rotl8(b, 1) ^ rotl8(b, 2) ^ rotl8(b, 3) ^ rotl8(b, 4) ^ 0x63;
		sbox[x] = s;
		invSbox[s] = x;
	}
	return { sbox, invSbox };
}

const tables = buildSboxes();

/** SubBytes için S-box. */
export const SBOX: Uint8Array = tables.sbox;
/** InvSubBytes için ters S-box. */
export const INV_SBOX: Uint8Array = tables.invSbox;

/** Anahtar genişletmede kullanılan round sabitleri (x^(i-1) GF(2^8)'de). */
export const RCON: readonly number[] = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];
