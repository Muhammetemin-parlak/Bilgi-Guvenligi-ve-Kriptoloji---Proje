import { mean, stdDev } from "./benchmark.ts";
import { bytesToHex, randomBytes } from "../src/common/bytes.ts";
import { type AesEngineMode, CipherEngine } from "../src/symmetric/cipher-engine.ts";

export const AES_BENCHMARK_MODES: AesEngineMode[] = ["MANUAL", "LIBRARY"];

/** Protokolün dosya parça boyutu 64 KiB'tır; tabloda en anlamlı satır odur. */
export const DEFAULT_AES_BENCHMARK_SIZES = [1024, 64 * 1024, 1024 * 1024];

/** Karşılaştırmada ve ölçümde kullanılan örnek AAD (gerçek protokolde zarf alanlarından üretilir). */
const BENCHMARK_AAD = new TextEncoder().encode("kripto-benchmark-aad");

export interface AesBenchmarkRow {
	mode: AesEngineMode;
	sizeBytes: number;
	runs: number;
	encryptMs: number;
	encryptStdMs: number;
	decryptMs: number;
	decryptStdMs: number;
	/** Şifreleme verimi, MiB/sn. */
	encryptMiBps: number;
}

export interface AesComparison {
	plaintextUtf8: string;
	keyHex: string;
	nonceHex: string;
	aadUtf8: string;
	manualHex: string;
	libraryHex: string;
	identical: boolean;
}

async function timeIt(fn: () => Promise<unknown>): Promise<number> {
	const start = performance.now();
	await fn();
	return performance.now() - start;
}

/** Compares MANUAL and LIBRARY AES-128-GCM outputs side by side on a fixed key/nonce/AAD/plaintext. */
export async function compareOutputs(plaintextUtf8 = "Merhaba Dunya"): Promise<AesComparison> {
	const key = Uint8Array.from(Buffer.from("1c567572dcec697ff57ce645d43e2333", "hex"));
	const nonce = Uint8Array.from(Buffer.from("000102030405060708090a0b", "hex"));
	const plain = new TextEncoder().encode(plaintextUtf8);

	const manual = bytesToHex(await new CipherEngine("MANUAL").encrypt(plain, key, nonce, BENCHMARK_AAD));
	const library = bytesToHex(await new CipherEngine("LIBRARY").encrypt(plain, key, nonce, BENCHMARK_AAD));
	return {
		plaintextUtf8,
		keyHex: bytesToHex(key),
		nonceHex: bytesToHex(nonce),
		aadUtf8: new TextDecoder().decode(BENCHMARK_AAD),
		manualHex: manual,
		libraryHex: library,
		identical: manual === library,
	};
}

/**
 * Her motor ve her boyut için `runs` ölçüm alır. `warmup` tur ölçüme dahil edilmez (JIT ısınması).
 * Ölçüm dışında, çözülen verinin orijinalle aynı olduğu (etiket doğrulaması dahil) denetlenir.
 * Her ölçümde GCM kuralına uygun olarak taze nonce kullanılır; nonce üretimi süreye dahil değildir.
 */
export async function benchmarkAes(
	sizes: number[] = DEFAULT_AES_BENCHMARK_SIZES,
	runs = 10,
	warmup = 2,
): Promise<AesBenchmarkRow[]> {
	const rows: AesBenchmarkRow[] = [];
	for (const mode of AES_BENCHMARK_MODES) {
		const engine = new CipherEngine(mode);
		for (const sizeBytes of sizes) {
			const key = randomBytes(16);
			const plain = randomBytes(sizeBytes);

			for (let i = 0; i < warmup; i++) {
				const nonce = engine.generateNonce();
				const warm = await engine.encrypt(plain, key, nonce, BENCHMARK_AAD);
				await engine.decrypt(warm, key, nonce, BENCHMARK_AAD);
			}

			const encTimes: number[] = [];
			const decTimes: number[] = [];
			for (let i = 0; i < runs; i++) {
				const nonce = engine.generateNonce();
				let sealed: Uint8Array = new Uint8Array(0);
				encTimes.push(
					await timeIt(async () => {
						sealed = await engine.encrypt(plain, key, nonce, BENCHMARK_AAD);
					}),
				);
				let decrypted: Uint8Array = new Uint8Array(0);
				decTimes.push(
					await timeIt(async () => {
						decrypted = await engine.decrypt(sealed, key, nonce, BENCHMARK_AAD);
					}),
				);
				if (bytesToHex(decrypted) !== bytesToHex(plain)) {
					throw new Error(`${mode}: ${sizeBytes} baytlık veri çözme sonrası farklı çıktı`);
				}
			}

			const encryptMs = mean(encTimes);
			rows.push({
				mode,
				sizeBytes,
				runs,
				encryptMs,
				encryptStdMs: stdDev(encTimes),
				decryptMs: mean(decTimes),
				decryptStdMs: stdDev(decTimes),
				encryptMiBps: sizeBytes / (1024 * 1024) / (encryptMs / 1000),
			});
		}
	}
	return rows;
}

function formatSize(bytes: number): string {
	if (bytes >= 1024 * 1024) {
		return `${bytes / (1024 * 1024)} MiB`;
	}
	if (bytes >= 1024) {
		return `${bytes / 1024} KiB`;
	}
	return `${bytes} B`;
}

/** Rapora yapıştırılabilir Markdown tablosu. */
export function formatAesTable(rows: AesBenchmarkRow[]): string {
	const lines = [
		"| Motor | Veri boyutu | Şifreleme (ms) | Çözme (ms) | Şifreleme verimi (MiB/sn) |",
		"| :--- | ---: | ---: | ---: | ---: |",
	];
	for (const r of rows) {
		lines.push(
			`| ${r.mode} | ${formatSize(r.sizeBytes)} ` +
				`| ${r.encryptMs.toFixed(3)} ± ${r.encryptStdMs.toFixed(3)} ` +
				`| ${r.decryptMs.toFixed(3)} ± ${r.decryptStdMs.toFixed(3)} ` +
				`| ${r.encryptMiBps.toFixed(2)} |`,
		);
	}
	return lines.join("\n");
}
