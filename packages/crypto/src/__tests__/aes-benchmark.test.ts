import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AES_BENCHMARK_MODES, benchmarkAes, compareOutputs, formatAesTable } from "../../scripts/aes-benchmark.ts";

describe("AES benchmark", () => {
	it("manual and WebCrypto AES produce identical output for the same input", async () => {
		const result = await compareOutputs("Merhaba Dunya");
		assert.equal(result.identical, true);
		assert.equal(result.manualHex, "0594329e575bd4e85eaf5d28de10767b"); // protokol Vektör 2
	});

	it("produces a row for each engine and size with positive durations", async () => {
		const sizes = [16, 1024];
		const rows = await benchmarkAes(sizes, 2, 1);
		assert.equal(rows.length, AES_BENCHMARK_MODES.length * sizes.length);
		for (const row of rows) {
			assert.ok(row.encryptMs > 0);
			assert.ok(row.decryptMs > 0);
			assert.ok(row.encryptMiBps > 0);
		}
	});

	it("the table includes both engines", async () => {
		const table = formatAesTable(await benchmarkAes([1024], 2, 1));
		assert.ok(table.includes("| MANUAL |"));
		assert.ok(table.includes("| LIBRARY |"));
		assert.ok(table.includes("1 KiB"));
	});
});
