import assert from "node:assert/strict";
import { randomBytes } from "../common/bytes.ts";
import { describe, it } from "node:test";
import { gmul, INV_SBOX, SBOX, xtime } from "../symmetric/aes-tables.ts";
import { decryptBlock, encryptBlock, expandKey } from "../symmetric/aes.ts";

const hex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("GF(2^8) arithmetic and S-box", () => {
	it("FIPS-197 §4.2 examples: xtime(0x57)=0xae, 0x57 • 0x83 = 0xc1", () => {
		assert.equal(xtime(0x57), 0xae);
		assert.equal(gmul(0x57, 0x83), 0xc1);
	});

	it("the S-box generated from its definition matches known values", () => {
		assert.equal(SBOX[0x00], 0x63);
		assert.equal(SBOX[0x01], 0x7c);
		assert.equal(SBOX[0x53], 0xed); // FIPS-197 §5.1.1 örneği
		assert.equal(SBOX[0xff], 0x16);
	});

	it("the S-box is a permutation and the inverse S-box reverses it", () => {
		assert.equal(new Set(SBOX).size, 256);
		for (let x = 0; x < 256; x++) {
			assert.equal(INV_SBOX[SBOX[x] as number], x);
		}
	});
});

describe("Key expansion (FIPS-197 Appendix A.1)", () => {
	const key = hex("2b7e151628aed2a6abf7158809cf4f3c");
	const roundKeys = expandKey(key);

	it("produces 176 bytes and uses the original key as the first round key", () => {
		assert.equal(roundKeys.length, 176);
		assert.equal(toHex(roundKeys.slice(0, 16)), toHex(key));
	});

	it("produces known intermediate and final round keys", () => {
		assert.equal(toHex(roundKeys.slice(16, 20)), "a0fafe17"); // w[4]
		assert.equal(toHex(roundKeys.slice(160, 176)), "d014f9a8c9ee2589e13f0cc8b6630ca6"); // round 10
	});

	it("rejects keys that are not 16 bytes long", () => {
		assert.throws(() => expandKey(new Uint8Array(15)));
		assert.throws(() => expandKey(new Uint8Array(24)));
	});
});

describe("Single-block encryption / decryption", () => {
	it("FIPS-197 Appendix B example", () => {
		const rk = expandKey(hex("2b7e151628aed2a6abf7158809cf4f3c"));
		const plain = hex("3243f6a8885a308d313198a2e0370734");
		const cipher = encryptBlock(plain, rk);
		assert.equal(toHex(cipher), "3925841d02dc09fbdc118597196a0b32");
		assert.equal(toHex(decryptBlock(cipher, rk)), toHex(plain));
	});

	it("FIPS-197 Appendix C.1 example (AES-128)", () => {
		const rk = expandKey(hex("000102030405060708090a0b0c0d0e0f"));
		const plain = hex("00112233445566778899aabbccddeeff");
		const cipher = encryptBlock(plain, rk);
		assert.equal(toHex(cipher), "69c4e0d86a7b0430d8cdb78070b4c55a");
		assert.equal(toHex(decryptBlock(cipher, rk)), toHex(plain));
	});

	it("round-trips 300 random blocks and is deterministic for repeated encryptions", () => {
		for (let i = 0; i < 300; i++) {
			const key = randomBytes(16);
			const block = randomBytes(16);
			const rk = expandKey(key);

			const ours = encryptBlock(block, rk);
			assert.equal(toHex(encryptBlock(block, expandKey(key))), toHex(ours));
			assert.equal(toHex(decryptBlock(ours, rk)), toHex(block));
		}
	});

	it("rejects blocks or round keys with invalid lengths", () => {
		const rk = expandKey(new Uint8Array(16));
		assert.throws(() => encryptBlock(new Uint8Array(15), rk));
		assert.throws(() => decryptBlock(new Uint8Array(17), rk));
		assert.throws(() => encryptBlock(new Uint8Array(16), new Uint8Array(100)));
	});
});
