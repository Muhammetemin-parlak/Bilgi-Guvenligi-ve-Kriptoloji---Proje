/**
 * GF(2^8) finite-field arithmetic and AES S-box tables over m(x) = x^8 + x^4 + x^3 + x + 1 (0x11b).
 */

/** Multiply by x in GF(2^8). */
export function xtime(a: number): number {
	return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
}

/** Russian peasant multiplication in GF(2^8). */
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

/**
 * Generates S-box and inverse S-box using the GF(2^8) generator 3 (255 steps instead of O(256^2)).
 */
function buildSboxes(): { sbox: Uint8Array; invSbox: Uint8Array } {
	const exp = new Uint8Array(256);
	const log = new Uint8Array(256);
	let value = 1;
	for (let i = 0; i < 255; i++) {
		exp[i] = value;
		log[value] = i;
		value = value ^ xtime(value);
	}

	const sbox = new Uint8Array(256);
	const invSbox = new Uint8Array(256);
	sbox[0] = 0x63;
	invSbox[0x63] = 0;

	for (let x = 1; x < 256; x++) {
		const inv = exp[(255 - (log[x] ?? 0)) % 255] ?? 0;
		const s =
			inv ^ rotl8(inv, 1) ^ rotl8(inv, 2) ^ rotl8(inv, 3) ^ rotl8(inv, 4) ^ 0x63;
		sbox[x] = s;
		invSbox[s] = x;
	}
	return { sbox, invSbox };
}

const tables = buildSboxes();

/** AES SubBytes lookup table. */
export const SBOX: Uint8Array = tables.sbox;
/** AES InvSubBytes lookup table. */
export const INV_SBOX: Uint8Array = tables.invSbox;

/** Key expansion round constants (x^(i-1) in GF(2^8)). */
export const RCON: readonly number[] = [
	0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36,
];
