import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	assertBrowserCryptoSupport,
	type BrowserCryptoProbeInput,
	BrowserCryptoUnavailableError,
	CHROMIUM_INSECURE_ORIGIN_FLAG,
	checkBrowserCryptoCapabilities,
} from "../lib/browser-capabilities.ts";

function fakeSubtle() {
	return {
		importKey: () => undefined,
		exportKey: () => undefined,
		generateKey: () => undefined,
		encrypt: () => undefined,
		decrypt: () => undefined,
		digest: () => undefined,
		deriveBits: () => undefined,
		sign: () => undefined,
		verify: () => undefined,
	};
}

function supportedProbe(
	overrides: Partial<BrowserCryptoProbeInput> = {},
): BrowserCryptoProbeInput {
	return {
		origin: "https://kripto.example",
		isSecureContext: true,
		crypto: {
			subtle: fakeSubtle(),
			getRandomValues: () => undefined,
		},
		bigInt: BigInt,
		textEncoder: TextEncoder,
		textDecoder: TextDecoder,
		...overrides,
	};
}

describe("browser crypto capability check", () => {
	it("reports support when all required capabilities are present", () => {
		const report = checkBrowserCryptoCapabilities(supportedProbe());
		assert.equal(report.supported, true);
		assert.equal(report.missingCapabilities.length, 0);
		assert.equal(report.missingAlgorithms.length, 0);
	});

	it("reports exact origin and flag instructions for an insecure HTTP origin", () => {
		const origin = "http://172.17.17.170:3000";
		const report = checkBrowserCryptoCapabilities(
			supportedProbe({
				origin,
				isSecureContext: false,
				crypto: {
					subtle: undefined,
					getRandomValues: undefined,
				},
			}),
		);

		assert.equal(report.supported, false);
		assert.equal(report.origin, origin);
		assert.equal(report.isSecureContext, false);
		assert.equal(report.insecureHttpOrigin, true);
		assert.equal(report.insecureOriginFlag, CHROMIUM_INSECURE_ORIGIN_FLAG);
		assert.deepEqual(
			report.missingCapabilities.map((issue) => issue.id),
			["secure-context", "subtle-crypto", "get-random-values"],
		);
		assert.ok(
			report.missingAlgorithms.includes("AES-128-GCM (LIBRARY / WebCrypto)"),
		);
		assert.ok(report.missingAlgorithms.includes("ECDH (P-256)"));
		assert.ok(report.missingAlgorithms.includes("RSA-OAEP (SHA-256)"));
		assert.ok(report.missingAlgorithms.includes("HKDF-SHA-256"));
		assert.ok(report.missingAlgorithms.includes("SHA-256"));
	});

	it("does not classify localhost HTTP as an insecure non-loopback origin", () => {
		const report = checkBrowserCryptoCapabilities(
			supportedProbe({ origin: "http://localhost:3000" }),
		);
		assert.equal(report.insecureHttpOrigin, false);
	});

	it("reports missing getRandomValues, BigInt, and text codecs independently", () => {
		const report = checkBrowserCryptoCapabilities(
			supportedProbe({
				crypto: {
					subtle: fakeSubtle(),
					getRandomValues: undefined,
				},
				bigInt: undefined,
				textEncoder: undefined,
				textDecoder: undefined,
			}),
		);

		assert.equal(report.supported, false);
		assert.deepEqual(
			report.missingCapabilities.map((issue) => issue.id),
			["get-random-values", "bigint", "text-encoder", "text-decoder"],
		);
		assert.ok(report.missingAlgorithms.includes("DH-2048"));
		assert.ok(report.missingAlgorithms.includes("KYBER-768 (ML-KEM)"));
	});

	it("reports missing SubtleCrypto methods when crypto.subtle is incomplete", () => {
		const report = checkBrowserCryptoCapabilities(
			supportedProbe({
				crypto: {
					subtle: { importKey: () => undefined },
					getRandomValues: () => undefined,
				},
			}),
		);

		assert.equal(report.supported, false);
		assert.equal(report.missingCapabilities[0]?.id, "subtle-methods");
		assert.match(report.missingCapabilities[0]?.detail ?? "", /deriveBits/);
		assert.match(report.missingCapabilities[0]?.detail ?? "", /encrypt/);
	});

	it("assertBrowserCryptoSupport throws a typed error containing the report", () => {
		const report = checkBrowserCryptoCapabilities(
			supportedProbe({ isSecureContext: false }),
		);
		assert.throws(
			() => assertBrowserCryptoSupport(report),
			(error) => {
				assert.ok(error instanceof BrowserCryptoUnavailableError);
				assert.equal(error.code, "CRYPTO_UNAVAILABLE");
				assert.equal(error.report.origin, "https://kripto.example");
				return true;
			},
		);
	});
});
