import type { KeyExchangeMethod } from "@kripto/protocol";
import {
	bytesToBase64,
	bytesToHex,
	hexToBytes,
} from "../../../lib/encoding.ts";
import { fnv1aHash } from "../../../lib/formatters.ts";
import type { InspectorPacket, TamperSimulationResult } from "./types.ts";

export { bytesToBase64, bytesToHex };

export function deriveDeterministicBytes(
	seed: string,
	byteLength: number,
): Uint8Array {
	const out = new Uint8Array(Math.max(0, byteLength));
	if (out.length === 0) {
		return out;
	}

	let state = fnv1aHash(seed || "kripto-seed");

	for (let i = 0; i < out.length; i += 1) {
		state ^= (i + 1) * 0x9e3779b9;
		state = Math.imul(state ^ (state >>> 15), 0x85ebca6b) >>> 0;
		state = Math.imul(state ^ (state >>> 13), 0xc2b2ae35) >>> 0;
		out[i] = (state ^ (state >>> 16)) & 0xff;
	}
	return out;
}

export function computePkcs7Padding(plaintextBytes: number): {
	paddingBytes: number;
	paddingHexByte: string;
	ciphertextBytes: number;
	blockCount: number;
} {
	const safePlaintext = Math.max(0, Math.floor(plaintextBytes));
	const paddingBytes = 16 - (safePlaintext % 16);
	const paddingHexByte = `0x${paddingBytes.toString(16).padStart(2, "0")}`;
	const ciphertextBytes = safePlaintext + paddingBytes;
	return {
		paddingBytes,
		paddingHexByte,
		ciphertextBytes,
		blockCount: ciphertextBytes / 16,
	};
}

export function deriveMockSessionKeyHex(
	clientId: string,
	method: KeyExchangeMethod,
): string {
	const keyBytes = deriveDeterministicBytes(
		`hkdf-sha256:${clientId}:secure-chat-v1:${method}`,
		16,
	);
	return bytesToHex(keyBytes);
}

export function formatHexGroups(hex: string, groupSize = 4): string {
	const upper = hex.toUpperCase();
	const groups: string[] = [];
	for (let i = 0; i < upper.length; i += groupSize) {
		groups.push(upper.slice(i, i + groupSize));
	}
	return groups.join(" ");
}

export function simulateCiphertextTamper(
	packet: InspectorPacket,
): TamperSimulationResult | null {
	if (
		packet.mode !== "SECURE" ||
		!packet.ciphertextHex ||
		packet.ciphertextHex.length < 2
	) {
		return null;
	}

	const lastByteOffset = packet.ciphertextHex.length - 2;
	const originalByteHex = packet.ciphertextHex
		.slice(lastByteOffset)
		.toLowerCase();
	const originalByte = Number.parseInt(originalByteHex, 16);
	const tamperedByte = originalByte ^ 0x01;
	const tamperedByteHex = tamperedByte.toString(16).padStart(2, "0");
	const tamperedCiphertextHex =
		packet.ciphertextHex.slice(0, lastByteOffset) + tamperedByteHex;
	const tamperedCiphertextBase64 = bytesToBase64(
		hexToBytes(tamperedCiphertextHex),
	);

	return {
		originalByteHex: `0x${originalByteHex}`,
		tamperedByteHex: `0x${tamperedByteHex}`,
		tamperedCiphertextHex,
		tamperedCiphertextBase64,
		affectedBlockIndex: Math.max(0, packet.cbcBlocks.length - 1),
		errorCode: "DECRYPT_FAILED",
		explanation:
			"Son şifreli blokta 1 bit bozulduğunda AES-128-CBC çözümü tüm bloğu değiştirir ve PKCS#7 dolgu doğrulaması başarısız olur; çerçeve DECRYPT_FAILED hatasıyla reddedilir.",
	};
}
