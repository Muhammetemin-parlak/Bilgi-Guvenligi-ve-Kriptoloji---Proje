import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AES_BENCHMARK_MODES, benchmarkAes, compareOutputs, formatAesTable } from "../aes-benchmark.ts";

describe("AES benchmark", () => {
	it("aynı girdi için manuel ve hazır AES çıktısı birebir aynıdır", () => {
		const result = compareOutputs("Merhaba Dunya");
		assert.equal(result.identical, true);
		assert.equal(result.manualHex, "0594329e575bd4e85eaf5d28de10767b"); // protokol Vektör 2
	});

	it("her motor ve boyut için satır üretir, süreler pozitiftir", () => {
		const sizes = [16, 1024];
		const rows = benchmarkAes(sizes, 2, 1);
		assert.equal(rows.length, AES_BENCHMARK_MODES.length * sizes.length);
		for (const row of rows) {
			assert.ok(row.encryptMs > 0);
			assert.ok(row.decryptMs > 0);
			assert.ok(row.encryptMiBps > 0);
		}
	});

	it("tablo iki motoru da içerir", () => {
		const table = formatAesTable(benchmarkAes([1024], 2, 1));
		assert.ok(table.includes("| MANUAL |"));
		assert.ok(table.includes("| LIBRARY |"));
		assert.ok(table.includes("1 KiB"));
	});
});
