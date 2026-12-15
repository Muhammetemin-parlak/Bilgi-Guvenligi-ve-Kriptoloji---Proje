import type { KeyExchangeMethod } from "@kripto/protocol";
import type { HandshakeMetrics } from "../types/domain.ts";

export const HANDSHAKE_BENCHMARKS: Record<KeyExchangeMethod, HandshakeMetrics> =
	{
		ECDH: {
			method: "ECDH",
			keyGenMs: 0.14,
			exchangeMs: 0.28,
			packetBytes: 130,
		},
		"KYBER-768": {
			method: "KYBER-768",
			keyGenMs: 0.21,
			exchangeMs: 0.34,
			packetBytes: 2272,
		},
		"DH-2048": {
			method: "DH-2048",
			keyGenMs: 14.8,
			exchangeMs: 19.4,
			packetBytes: 512,
		},
		"RSA-2048": {
			method: "RSA-2048",
			keyGenMs: 38.2,
			exchangeMs: 2.15,
			packetBytes: 550,
		},
	};

export const MOCK_HANDSHAKE_METRICS = HANDSHAKE_BENCHMARKS;
