import { bytesToHex, randomBytes } from "../src/common/bytes.ts";
import { KeyExchangeOrchestrator } from "../src/key-exchange/orchestrator.ts";
import type { KeyExchangeMethod } from "../src/key-exchange/types.ts";

/** Tek bir el sıkışmanın ölçümü. */
export interface BenchmarkSample {
	/** Sunucunun anahtar malzemesini üretme süresi (initServer). */
	keyGenMs: number;
	/** keyGen'den sonra iki tarafta da AES anahtarı hazır olana kadar geçen süre. */
	exchangeMs: number;
	/** Anahtar değişimi sırasında ağda giden toplam ham bayt (sunucu verisi + istemci verisi). */
	packetBytes: number;
}

export interface BenchmarkStats {
	keyGenMs: number;
	exchangeMs: number;
	packetBytes: number;
}

export interface BenchmarkResult {
	method: KeyExchangeMethod;
	runs: number;
	samples: BenchmarkSample[];
	mean: BenchmarkStats;
	stdDev: BenchmarkStats;
}

export const BENCHMARK_METHODS: KeyExchangeMethod[] = [
	"RSA-2048",
	"DH-2048",
	"ECDH",
	"KYBER-768",
];

const toHex = bytesToHex;

export function mean(values: number[]): number {
	return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Örneklem standart sapması (n-1). Tek ölçümde 0 döner. */
export function stdDev(values: number[]): number {
	if (values.length < 2) {
		return 0;
	}
	const m = mean(values);
	const variance = values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1);
	return Math.sqrt(variance);
}

export function summarize(samples: BenchmarkSample[]): {
	mean: BenchmarkStats;
	stdDev: BenchmarkStats;
} {
	const pick = (key: keyof BenchmarkSample) => samples.map((s) => s[key]);
	return {
		mean: {
			keyGenMs: mean(pick("keyGenMs")),
			exchangeMs: mean(pick("exchangeMs")),
			packetBytes: mean(pick("packetBytes")),
		},
		stdDev: {
			keyGenMs: stdDev(pick("keyGenMs")),
			exchangeMs: stdDev(pick("exchangeMs")),
			packetBytes: stdDev(pick("packetBytes")),
		},
	};
}

/**
 * Tek bir el sıkışmayı (sunucu + istemci aynı süreçte) yürütüp ölçer.
 * Süreler ağ gecikmesini İÇERMEZ; yalnızca kriptografik hesap süresidir.
 */
export async function measureOnce(
	orchestrator: KeyExchangeOrchestrator,
	method: KeyExchangeMethod,
	clientId = "benchmark-client",
): Promise<BenchmarkSample> {
	const client = orchestrator.getStrategy(method);

	// 1) Anahtar üretimi: sunucu tarafı anahtar malzemesi
	const t0 = performance.now();
	const init = await orchestrator.initServer(method);
	const t1 = performance.now();

	// 2) Anahtar değişimi: istemci verisi, sunucunun çözmesi, iki tarafta HKDF
	const twoRound = orchestrator.requiresServerKeyRound(method);
	const clientBegin = await client.clientBegin(twoRound ? init.serverPublicKey : null);
	const serverSecret = await orchestrator.completeServer(
		method,
		clientBegin.clientPayload,
		init.state,
	);
	const clientSecret = await client.clientFinish(
		clientBegin.state,
		twoRound ? null : init.serverPublicKey,
	);
	// Gerçek el sıkışmadaki gibi: tuz = clientNonce(32 B) || serverNonce(32 B), info = "kripto-v1:enc:<yöntem>:<clientId>"
	const salt = randomBytes(64);
	const info = `kripto-v1:enc:${method}:${clientId}`;
	const serverKey = await orchestrator.deriveAesKey(serverSecret, salt, info);
	const clientKey = await orchestrator.deriveAesKey(clientSecret, salt, info);
	const t2 = performance.now();

	// Doğrulama (süre ölçümünün dışında): iki taraf aynı anahtarı bulmuş olmalı.
	if (toHex(serverKey) !== toHex(clientKey)) {
		throw new Error(`${method}: benchmark sırasında iki tarafın anahtarı uyuşmadı`);
	}

	return {
		keyGenMs: t1 - t0,
		exchangeMs: t2 - t1,
		packetBytes: init.serverPublicKey.length + clientBegin.clientPayload.length,
	};
}

/**
 * Bir yöntemi `runs` kez ölçüp ortalamasını alır (ödev: 10 ölçüm ortalaması).
 * `warmup` kadar ölçüm sayılmadan önce çalıştırılır: ilk çağrı JIT derlemesi ve
 * WebCrypto başlatma maliyeti yüzünden gerçek değerden belirgin şekilde yavaştır.
 */
export async function benchmarkMethod(
	orchestrator: KeyExchangeOrchestrator,
	method: KeyExchangeMethod,
	runs = 10,
	warmup = 2,
): Promise<BenchmarkResult> {
	for (let i = 0; i < warmup; i++) {
		await measureOnce(orchestrator, method);
	}
	const samples: BenchmarkSample[] = [];
	for (let i = 0; i < runs; i++) {
		samples.push(await measureOnce(orchestrator, method));
	}
	return { method, runs, samples, ...summarize(samples) };
}

export async function runBenchmark(
	orchestrator = new KeyExchangeOrchestrator(),
	runs = 10,
	warmup = 2,
): Promise<BenchmarkResult[]> {
	const results: BenchmarkResult[] = [];
	for (const method of BENCHMARK_METHODS) {
		results.push(await benchmarkMethod(orchestrator, method, runs, warmup));
	}
	return results;
}

/** Rapora yapıştırılabilir Markdown tablosu. */
export function formatMarkdownTable(results: BenchmarkResult[]): string {
	const lines = [
		"| Yöntem | Anahtar üretme (ms) | Anahtar değişimi (ms) | Ağa giden paket (bayt) |",
		"| :--- | ---: | ---: | ---: |",
	];
	for (const r of results) {
		lines.push(
			`| ${r.method} | ${r.mean.keyGenMs.toFixed(3)} ± ${r.stdDev.keyGenMs.toFixed(3)} ` +
				`| ${r.mean.exchangeMs.toFixed(3)} ± ${r.stdDev.exchangeMs.toFixed(3)} ` +
				`| ${r.mean.packetBytes} |`,
		);
	}
	return lines.join("\n");
}
