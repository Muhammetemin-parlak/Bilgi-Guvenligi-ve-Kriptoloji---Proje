import { mean, stdDev } from "./benchmark.ts";
import { type AesEngineMode, CipherEngine } from "../src/symmetric/cipher-engine.ts";

export const AES_BENCHMARK_MODES: AesEngineMode[] = ["MANUAL", "LIBRARY"];

/** Protokolün dosya parça boyutu 64 KiB'tır; tabloda en anlamlı satır odur. */
export const DEFAULT_AES_BENCHMARK_SIZES = [1024, 64 * 1024, 1024 * 1024];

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
	ivHex: string;
	manualHex: string;
	libraryHex: string;
	identical: boolean;
}

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

async function timeIt(fn: () => Promise<unknown>): Promise<number> {
	const start = performance.now();
	await fn();
	return performance.now() - start;
}

/** Sabit anahtar/IV/metin ile iki motorun çıktısını yan yana karşılaştırır. */
export async function compareOutputs(plaintextUtf8 = "Merhaba Dunya"): Promise<AesComparison> {
	const key = Uint8Array.from(Buffer.from("02302f3a7aba80a0d2c164a0dccadd16", "hex"));
	const iv = Uint8Array.from(Buffer.from("00112233445566778899aabbccddeeff", "hex"));
	const plain = new TextEncoder().encode(plaintextUtf8);

	const manual = toHex(await new CipherEngine("MANUAL").encrypt(plain, key, iv));
	const library = toHex(await new CipherEngine("LIBRARY").encrypt(plain, key, iv));
	return {
		plaintextUtf8,
		keyHex: toHex(key),
		ivHex: toHex(iv),
		manualHex: manual,
		libraryHex: library,
		identical: manual === library,
	};
}

/**
 * Her motor ve her boyut için `runs` ölçüm alır. `warmup` tur ölçüme dahil edilmez (JIT ısınması).
 * Ölçüm dışında, çözülen verinin orijinalle aynı olduğu doğrulanır.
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
			const key = new Uint8Array(16);
			globalThis.crypto.getRandomValues(key);
			const iv = engine.generateIv();
			const plain = new Uint8Array(sizeBytes);
			for (let offset = 0; offset < sizeBytes; offset += 65536) {
				globalThis.crypto.getRandomValues(plain.subarray(offset, Math.min(offset + 65536, sizeBytes)));
			}

			let cipher = await engine.encrypt(plain, key, iv);
			for (let i = 0; i < warmup; i++) {
				cipher = await engine.encrypt(plain, key, iv);
				await engine.decrypt(cipher, key, iv);
			}

			const encTimes: number[] = [];
			const decTimes: number[] = [];
			for (let i = 0; i < runs; i++) {
				encTimes.push(
					await timeIt(async () => {
						cipher = await engine.encrypt(plain, key, iv);
					}),
				);
				let decrypted: Uint8Array = new Uint8Array(0);
				decTimes.push(
					await timeIt(async () => {
						decrypted = await engine.decrypt(cipher, key, iv);
					}),
				);
				if (toHex(decrypted) !== toHex(plain)) {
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
