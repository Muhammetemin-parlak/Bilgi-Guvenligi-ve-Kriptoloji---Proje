import {
	bytesToHex,
	concatBytes,
	HANDSHAKE_NONCE_LENGTH_BYTES,
	InvalidCertificateError,
	type KeyExchangeOrchestrator,
	randomBytes,
	verifyCanonicalCertificate,
	verifyEcdsaP256Sha256Base64,
} from "@kripto/crypto";
import {
	buildHandshakeTranscriptBytes,
	buildHkdfInfo,
	type CanonicalCertificate,
	handshakeCompleteResponseSchema,
	handshakeServerKeyResponseSchema,
} from "@kripto/protocol";
import { base64ToBytes, bytesToBase64 } from "../lib/encoding.ts";
import type {
	HandshakeParams,
	HandshakeResult,
	ServerTrustInfo,
} from "./crypto-bridge.ts";
import { createAbortError } from "./parsers.ts";

function codedError(message: string, code: string): Error {
	const error = new Error(message) as Error & { code: string };
	error.code = code;
	return error;
}

function throwIfAborted(signal?: AbortSignal): void {
	if (signal?.aborted) {
		throw createAbortError("El sıkışma iptal edildi.");
	}
}

function areCertificatesEqual(
	a: CanonicalCertificate | null,
	b: CanonicalCertificate,
): boolean {
	if (!a) {
		return false;
	}
	return (
		a.version === b.version &&
		a.subjectId === b.subjectId &&
		a.role === b.role &&
		a.publicKeyBase64 === b.publicKeyBase64 &&
		a.issuedAt === b.issuedAt &&
		a.expiresAt === b.expiresAt &&
		a.issuer === b.issuer &&
		a.signatureBase64 === b.signatureBase64
	);
}

export interface SignedHandshakeContext {
	orchestrator: KeyExchangeOrchestrator;
	trustedRootPublicKeyBase64: string;
	expectedIssuer: string;
	onSessionKeyInstalled: (aesKey: Uint8Array) => void;
	onHandshakeFailed: () => void;
}

/**
 * Executes a 1-round (`ECDH`, `DH-2048`) or 2-round (`RSA-2048`, `KYBER-768`)
 * authenticated key exchange:
 *  1. Verifies `serverCert` against the pinned Root CA (and round consistency).
 *  2. Verifies `transcriptSignature` over the canonical handshake transcript.
 *  3. Derives the 16-byte AES-128-GCM key via HKDF-SHA256 using
 *     `salt = clientNonce || serverNonce` (64 bytes).
 */
export async function executeSignedHandshake(
	params: HandshakeParams,
	context: SignedHandshakeContext,
): Promise<HandshakeResult> {
	throwIfAborted(params.signal);
	const clientId = params.clientId?.trim() || "client";
	const clientNonceBytes = randomBytes(HANDSHAKE_NONCE_LENGTH_BYTES);
	const clientNonce = bytesToBase64(clientNonceBytes);
	let rawSecret: Uint8Array | null = null;

	const verifyServerCertificate = async (cert: unknown) => {
		try {
			return await verifyCanonicalCertificate(cert, {
				trustedRootPublicKeyBase64: context.trustedRootPublicKeyBase64,
				expectedIssuer: context.expectedIssuer,
				expectedRole: "server",
			});
		} catch (error) {
			if (error instanceof InvalidCertificateError) {
				throw error;
			}
			throw codedError(
				"Sunucu sertifikası doğrulanamadı (geçersiz veya süresi dolmuş).",
				"INVALID_CERT",
			);
		}
	};

	try {
		if (!params.skipSetMode) {
			await params.rpc.request(
				"session.set-mode",
				{ mode: "SECURE" },
				{ signal: params.signal },
			);
		}

		let serverPublicKey: Uint8Array | null = null;
		let serverKeyGenMs = 0;
		let firstServerNonce: string | null = null;
		let firstCert: CanonicalCertificate | null = null;
		let firstServerPublicKeyBase64: string | null = null;

		if (context.orchestrator.requiresServerKeyRound(params.method)) {
			const rawRes = await params.rpc.request(
				"handshake.server-key",
				{ method: params.method, clientNonce },
				{ signal: params.signal },
			);
			const parsedRes = handshakeServerKeyResponseSchema.safeParse(rawRes);
			if (!parsedRes.success) {
				throw codedError(
					"Sunucu açık anahtar yanıtı geçersiz.",
					"INVALID_PAYLOAD",
				);
			}
			await verifyServerCertificate(parsedRes.data.serverCert);
			serverPublicKey = base64ToBytes(parsedRes.data.serverPublicKey);
			serverKeyGenMs = parsedRes.data.keyGenMs;
			firstServerNonce = parsedRes.data.serverNonce;
			firstCert = parsedRes.data.serverCert;
			firstServerPublicKeyBase64 = parsedRes.data.serverPublicKey;
		}

		throwIfAborted(params.signal);

		const strategy = context.orchestrator.getStrategy(params.method);
		const clientStartedAt = performance.now();
		const begin = await strategy.clientBegin(serverPublicKey);

		throwIfAborted(params.signal);

		const clientPayloadBase64 = bytesToBase64(begin.clientPayload);
		const rawComplete = await params.rpc.request(
			"handshake.complete",
			{
				method: params.method,
				clientPayload: clientPayloadBase64,
				clientNonce,
			},
			{ signal: params.signal },
		);
		const parsedComplete =
			handshakeCompleteResponseSchema.safeParse(rawComplete);
		if (!parsedComplete.success) {
			throw codedError(
				"El sıkışma tamamlama yanıtı geçersiz.",
				"INVALID_PAYLOAD",
			);
		}
		const complete = parsedComplete.data;

		const certInfo = await verifyServerCertificate(complete.serverCert);
		if (firstServerNonce !== null) {
			if (
				!areCertificatesEqual(firstCert, complete.serverCert) ||
				complete.serverNonce !== firstServerNonce
			) {
				throw codedError(
					"Sunucu sertifikası el sıkışma turları arasında değişti.",
					"INVALID_CERT",
				);
			}
		}

		const serverPublicKeyBase64 =
			firstServerPublicKeyBase64 ?? complete.serverPayload;
		if (serverPublicKeyBase64 === null) {
			throw codedError(
				"Sunucu açık anahtarı yanıtta eksik.",
				"INVALID_PAYLOAD",
			);
		}

		const transcriptBytes = buildHandshakeTranscriptBytes({
			method: params.method,
			clientId,
			clientNonce,
			serverNonce: complete.serverNonce,
			serverPublicKeyBase64,
			clientPayloadBase64,
			serverCertSignatureBase64: complete.serverCert.signatureBase64,
		});
		const transcriptOk = await verifyEcdsaP256Sha256Base64(
			complete.serverCert.publicKeyBase64,
			transcriptBytes,
			complete.transcriptSignature,
		);
		if (!transcriptOk) {
			throw codedError(
				"Sunucunun el sıkışma imzası doğrulanamadı.",
				"INVALID_SIGNATURE",
			);
		}

		const serverPayload =
			complete.serverPayload === null
				? null
				: base64ToBytes(complete.serverPayload);
		rawSecret = await strategy.clientFinish(begin.state, serverPayload);

		const serverNonceBytes = base64ToBytes(complete.serverNonce);
		if (serverNonceBytes.byteLength !== HANDSHAKE_NONCE_LENGTH_BYTES) {
			throw codedError("Sunucu nonce'u geçersiz.", "INVALID_PAYLOAD");
		}
		const salt = concatBytes(clientNonceBytes, serverNonceBytes);
		const info = buildHkdfInfo(params.method, clientId);
		const aesKey = await context.orchestrator.deriveAesKey(
			rawSecret,
			salt,
			info,
		);
		rawSecret.fill(0);
		rawSecret = null;

		const clientElapsedMs = performance.now() - clientStartedAt;
		context.onSessionKeyInstalled(aesKey);

		const trust: ServerTrustInfo = {
			subjectId: certInfo.subjectId,
			issuer: certInfo.issuer,
			publicKeyBase64: certInfo.publicKeyBase64,
			fingerprintHex: certInfo.fingerprintHex,
			issuedAt: certInfo.issuedAt,
			expiresAt: certInfo.expiresAt,
			verifiedAt: Date.now(),
		};

		const keyGenMs = Number.isFinite(complete.keyGenMs)
			? complete.keyGenMs
			: serverKeyGenMs;
		const exchangeMs = Number.isFinite(complete.exchangeMs)
			? complete.exchangeMs
			: clientElapsedMs;
		const packetBytes = Number.isFinite(complete.packetBytes)
			? complete.packetBytes
			: (serverPublicKey?.byteLength ?? serverPayload?.byteLength ?? 0) +
				begin.clientPayload.byteLength;

		return {
			sessionKeyHex: bytesToHex(aesKey),
			metrics: {
				method: params.method,
				keyGenMs,
				exchangeMs,
				packetBytes,
			},
			trust,
		};
	} catch (error) {
		rawSecret?.fill(0);
		context.onHandshakeFailed();
		throw error;
	}
}
