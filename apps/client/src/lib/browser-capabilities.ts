export const CHROMIUM_INSECURE_ORIGIN_FLAG =
	"chrome://flags/#unsafely-treat-insecure-origin-as-secure";

const REQUIRED_SUBTLE_METHODS = [
	"importKey",
	"exportKey",
	"generateKey",
	"encrypt",
	"decrypt",
	"digest",
	"deriveBits",
	"sign",
	"verify",
] as const;

const WEBCRYPTO_ALGORITHMS = [
	"AES-128-GCM (LIBRARY / WebCrypto)",
	"SHA-256",
	"ECDH (P-256)",
	"ECDSA (P-256)",
	"RSA-OAEP (SHA-256)",
	"HKDF-SHA-256",
];

export interface BrowserCryptoProbeInput {
	origin?: string;
	isSecureContext?: boolean;
	crypto?: {
		subtle?: unknown;
		getRandomValues?: unknown;
	} | null;
	bigInt?: unknown;
	textEncoder?: unknown;
	textDecoder?: unknown;
}

export interface BrowserCryptoCapabilityIssue {
	id:
		| "secure-context"
		| "webcrypto"
		| "subtle-crypto"
		| "subtle-methods"
		| "get-random-values"
		| "bigint"
		| "text-encoder"
		| "text-decoder";
	label: string;
	detail: string;
	blocks: string[];
}

export interface BrowserCryptoCapabilityReport {
	supported: boolean;
	origin: string;
	isSecureContext: boolean;
	insecureHttpOrigin: boolean;
	missingCapabilities: BrowserCryptoCapabilityIssue[];
	missingAlgorithms: string[];
	insecureOriginFlag: string;
}

export class BrowserCryptoUnavailableError extends Error {
	readonly code = "CRYPTO_UNAVAILABLE" as const;
	readonly report: BrowserCryptoCapabilityReport;

	constructor(report: BrowserCryptoCapabilityReport) {
		super(
			`Tarayıcı kriptografi desteği yetersiz: ${report.missingCapabilities
				.map((issue) => issue.label)
				.join(", ")}`,
		);
		this.name = "BrowserCryptoUnavailableError";
		this.report = report;
	}
}

function defaultProbe(): BrowserCryptoProbeInput {
	const hasWindow = typeof window !== "undefined";
	const cryptoObject =
		typeof globalThis.crypto !== "undefined"
			? globalThis.crypto
			: hasWindow
				? window.crypto
				: undefined;
	return {
		origin:
			hasWindow && window.location?.origin
				? window.location.origin
				: "http://localhost",
		isSecureContext: hasWindow ? Boolean(window.isSecureContext) : true,
		crypto: cryptoObject
			? {
					subtle: cryptoObject.subtle,
					getRandomValues: cryptoObject.getRandomValues,
				}
			: null,
		bigInt: typeof BigInt === "function" ? BigInt : undefined,
		textEncoder: typeof TextEncoder === "function" ? TextEncoder : undefined,
		textDecoder: typeof TextDecoder === "function" ? TextDecoder : undefined,
	};
}

function isNonLoopbackHttpOrigin(origin: string): boolean {
	try {
		const url = new URL(origin);
		if (url.protocol !== "http:") {
			return false;
		}
		const host = url.hostname.toLowerCase();
		return !(
			host === "localhost" ||
			host.endsWith(".localhost") ||
			host === "127.0.0.1" ||
			host === "::1" ||
			host === "[::1]"
		);
	} catch {
		return origin.startsWith("http://");
	}
}

function missingSubtleMethods(subtle: unknown): string[] {
	if (typeof subtle !== "object" || subtle === null) {
		return [...REQUIRED_SUBTLE_METHODS];
	}
	const record = subtle as Record<string, unknown>;
	return REQUIRED_SUBTLE_METHODS.filter(
		(method) => typeof record[method] !== "function",
	);
}

let cachedDefaultReport: BrowserCryptoCapabilityReport | null = null;

/**
 * Synchronous browser capability probe. Must run before any WebSocket or
 * key-exchange initialization so unsupported contexts never start a handshake.
 */
export function checkBrowserCryptoCapabilities(
	probe?: BrowserCryptoProbeInput,
): BrowserCryptoCapabilityReport {
	if (!probe && cachedDefaultReport) {
		return cachedDefaultReport;
	}
	const resolvedProbe = probe ?? defaultProbe();
	const origin = resolvedProbe.origin ?? "";
	const isSecureContext = resolvedProbe.isSecureContext === true;
	const missingCapabilities: BrowserCryptoCapabilityIssue[] = [];

	if (!isSecureContext) {
		missingCapabilities.push({
			id: "secure-context",
			label: "Güvenli bağlam (window.isSecureContext)",
			detail: "Sayfa güvenli bağlamda değil; WebCrypto kullanılamıyor.",
			blocks: WEBCRYPTO_ALGORITHMS,
		});
	}

	const cryptoObject = resolvedProbe.crypto ?? null;
	const missingMethods = missingSubtleMethods(cryptoObject?.subtle);
	if (!cryptoObject) {
		missingCapabilities.push({
			id: "webcrypto",
			label: "WebCrypto (globalThis.crypto)",
			detail: "Tarayıcı crypto nesnesi sağlamıyor.",
			blocks: WEBCRYPTO_ALGORITHMS,
		});
	} else if (
		cryptoObject.subtle === undefined ||
		cryptoObject.subtle === null
	) {
		missingCapabilities.push({
			id: "subtle-crypto",
			label: "WebCrypto SubtleCrypto (crypto.subtle)",
			detail:
				"crypto.subtle kullanılamıyor; büyük olasılıkla sayfa güvenli bağlamda açılmadı.",
			blocks: WEBCRYPTO_ALGORITHMS,
		});
	} else if (missingMethods.length > 0) {
		missingCapabilities.push({
			id: "subtle-methods",
			label: "WebCrypto yöntemleri (crypto.subtle)",
			detail: `Eksik yöntemler: ${missingMethods.join(", ")}`,
			blocks: WEBCRYPTO_ALGORITHMS,
		});
	}

	if (typeof cryptoObject?.getRandomValues !== "function") {
		missingCapabilities.push({
			id: "get-random-values",
			label: "Kriptografik rastgele sayı üretimi (crypto.getRandomValues)",
			detail:
				"Güvenli nonce ve anahtar malzemesi üretmek için getRandomValues gerekli.",
			blocks: ["Rastgele sayı üretimi (nonce, RSA sırrı, DH üssü)"],
		});
	}

	if (typeof resolvedProbe.bigInt !== "function") {
		missingCapabilities.push({
			id: "bigint",
			label: "BigInt desteği",
			detail: "DH-2048 ve ML-KEM-768 (Kyber) hesaplamaları BigInt gerektirir.",
			blocks: ["DH-2048", "KYBER-768 (ML-KEM)"],
		});
	}

	if (typeof resolvedProbe.textEncoder !== "function") {
		missingCapabilities.push({
			id: "text-encoder",
			label: "TextEncoder",
			detail:
				"UTF-8 kodlama protokol mesajları ve HKDF parametreleri için gerekli.",
			blocks: ["UTF-8 kodlama (protokol ve HKDF)"],
		});
	}

	if (typeof resolvedProbe.textDecoder !== "function") {
		missingCapabilities.push({
			id: "text-decoder",
			label: "TextDecoder",
			detail: "Çözülen UTF-8 metinlerin okunması için gerekli.",
			blocks: ["UTF-8 çözme (protokol mesajları)"],
		});
	}

	const missingAlgorithms = Array.from(
		new Set(missingCapabilities.flatMap((issue) => issue.blocks)),
	);

	const report: BrowserCryptoCapabilityReport = {
		supported: missingCapabilities.length === 0,
		origin,
		isSecureContext,
		insecureHttpOrigin: isNonLoopbackHttpOrigin(origin),
		missingCapabilities,
		missingAlgorithms,
		insecureOriginFlag: CHROMIUM_INSECURE_ORIGIN_FLAG,
	};
	if (!probe) {
		cachedDefaultReport = report;
	}
	return report;
}

export function assertBrowserCryptoSupport(
	report: BrowserCryptoCapabilityReport = checkBrowserCryptoCapabilities(),
): void {
	if (!report.supported) {
		throw new BrowserCryptoUnavailableError(report);
	}
}
