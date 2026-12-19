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

/** Splits a GCM combined payload (`CT || 16-byte tag`) into its parts. */
export function splitGcmPayload(
	combined: Uint8Array,
): { ciphertext: Uint8Array; tag: Uint8Array } | null {
	if (combined.byteLength < 16) {
		return null;
	}
	return {
		ciphertext: combined.subarray(0, combined.byteLength - 16),
		tag: combined.subarray(combined.byteLength - 16),
	};
}

/**
 * Simulates a 1-bit tamper: by default the last tag byte is flipped, which
 * makes AEAD verification fail wholesale (`DECRYPT_FAILED`) without leaking
 * any plaintext.
 */
export function simulateGcmTamper(
	packet: InspectorPacket,
	part: "tag" | "ciphertext" = "tag",
): TamperSimulationResult | null {
	if (packet.mode !== "SECURE" || !packet.ciphertextBase64) {
		return null;
	}
	const combinedHex = packet.ciphertextBase64
		? bytesToHex(hexToBytes(packet.ciphertextBase64))
		: packet.ciphertextHex;
	if (!combinedHex || combinedHex.length < 34) {
		return null;
	}
	const combined = hexToBytes(combinedHex);
	const split = splitGcmPayload(combined);
	if (!split) {
		return null;
	}

	const tamperedCombined = new Uint8Array(combined);
	let originalByteHex: string;
	let tamperedByteHex: string;
	if (part === "tag") {
		const offset = tamperedCombined.byteLength - 1;
		originalByteHex = combined[offset]?.toString(16).padStart(2, "0") ?? "00";
		tamperedCombined[offset] = (tamperedCombined[offset] ?? 0) ^ 0x01;
		tamperedByteHex = (tamperedCombined[offset] ?? 0)
			.toString(16)
			.padStart(2, "0");
	} else {
		originalByteHex = combined[0]?.toString(16).padStart(2, "0") ?? "00";
		tamperedCombined[0] = (tamperedCombined[0] ?? 0) ^ 0x01;
		tamperedByteHex = (tamperedCombined[0] ?? 0).toString(16).padStart(2, "0");
	}

	const tamperedSplit = splitGcmPayload(tamperedCombined);
	return {
		originalByteHex: `0x${originalByteHex}`,
		tamperedByteHex: `0x${tamperedByteHex}`,
		tamperedCiphertextHex: bytesToHex(tamperedCombined),
		tamperedCiphertextBase64: bytesToBase64(tamperedCombined),
		originalTagHex: bytesToHex(split.tag),
		tamperedTagHex: tamperedSplit ? bytesToHex(tamperedSplit.tag) : "",
		affectedPart: part,
		errorCode: "DECRYPT_FAILED",
		explanation:
			"GCM kimlik doğrulama etiketi doğrulanamadığı için çözme tamamen reddedilir; düz metin açığa çıkmaz.",
	};
}
