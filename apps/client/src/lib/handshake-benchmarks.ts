import type { KeyExchangeMethod } from "@kripto/protocol";
import type { HandshakeMetrics } from "../types/domain.ts";

/**
 * Real benchmark measurements produced by `@kripto/crypto` (`src/run-benchmark.ts`,
 * 10 iterations, 2 warmups, Node.js crypto / ML-KEM-768, excluding network latency).
 */
export const HANDSHAKE_BENCHMARKS: Record<KeyExchangeMethod, HandshakeMetrics> =
	{
		ECDH: {
			method: "ECDH",
			keyGenMs: 0.06,
			exchangeMs: 0.3,
			packetBytes: 130,
		},
		"KYBER-768": {
			method: "KYBER-768",
			keyGenMs: 0.46,
			exchangeMs: 1.22,
			packetBytes: 2272,
		},
		"DH-2048": {
			method: "DH-2048",
			keyGenMs: 1.14,
			exchangeMs: 3.64,
			packetBytes: 512,
		},
		"RSA-2048": {
			method: "RSA-2048",
			keyGenMs: 25.33,
			exchangeMs: 0.9,
			packetBytes: 550,
		},
	};
