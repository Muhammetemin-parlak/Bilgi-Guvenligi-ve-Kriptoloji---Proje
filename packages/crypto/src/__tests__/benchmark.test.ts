import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	BENCHMARK_METHODS,
	benchmarkMethod,
	formatMarkdownTable,
	measureOnce,
	runBenchmark,
	summarize,
} from "../../scripts/benchmark.ts";
import { KeyExchangeOrchestrator } from "../key-exchange/orchestrator.ts";
import type { KeyExchangeMethod } from "../key-exchange/types.ts";

// docs/protocol.md örneklerindeki packetBytes: sunucu verisi + istemci verisi (ham bayt).
const EXPECTED_PACKET_BYTES: Record<KeyExchangeMethod, number> = {
	"ECDH": 65 + 65,
	"DH-2048": 256 + 256,
	"RSA-2048": 294 + 256,
	"KYBER-768": 1184 + 1088,
};

describe("summarize (statistics)", () => {
	it("computes the mean and sample standard deviation correctly", () => {
		const { mean, stdDev } = summarize([
			{ keyGenMs: 1, exchangeMs: 10, packetBytes: 100 },
			{ keyGenMs: 3, exchangeMs: 10, packetBytes: 100 },
		]);
		assert.equal(mean.keyGenMs, 2);
		assert.equal(mean.exchangeMs, 10);
		assert.equal(mean.packetBytes, 100);
		// (1-2)^2 + (3-2)^2 = 2, n-1 = 1  =>  sqrt(2)
		assert.ok(Math.abs(stdDev.keyGenMs - Math.SQRT2) < 1e-12);
		assert.equal(stdDev.exchangeMs, 0);
	});

	it("sample standard deviation is 0 for a single measurement", () => {
		const { stdDev } = summarize([{ keyGenMs: 5, exchangeMs: 5, packetBytes: 5 }]);
		assert.equal(stdDev.keyGenMs, 0);
	});
});

describe("measureOnce / benchmarkMethod", () => {
	for (const method of BENCHMARK_METHODS) {
		it(`${method}: returns a positive duration and the expected packet size`, async () => {
			const sample = await measureOnce(new KeyExchangeOrchestrator(), method);
			assert.ok(sample.keyGenMs > 0);
			assert.ok(sample.exchangeMs > 0);
			assert.equal(sample.packetBytes, EXPECTED_PACKET_BYTES[method]);
		});
	}

	it("runs the requested number of measurements and computes the average from samples", async () => {
		const result = await benchmarkMethod(new KeyExchangeOrchestrator(), "ECDH", 10, 1);
		assert.equal(result.runs, 10);
		assert.equal(result.samples.length, 10);
		const manualMean = result.samples.reduce((s, x) => s + x.exchangeMs, 0) / 10;
		assert.ok(Math.abs(result.mean.exchangeMs - manualMean) < 1e-9);
	});
});

describe("runBenchmark / formatMarkdownTable", () => {
	it("produces results for four methods and includes all of them in the table", async () => {
		const results = await runBenchmark(new KeyExchangeOrchestrator(), 2, 1);
		assert.deepEqual(
			results.map((r) => r.method),
			BENCHMARK_METHODS,
		);
		const table = formatMarkdownTable(results);
		for (const method of BENCHMARK_METHODS) {
			assert.ok(table.includes(`| ${method} |`), method);
		}
		assert.ok(table.includes("| 2272 |")); // Kyber: 1184 + 1088
	});
});
