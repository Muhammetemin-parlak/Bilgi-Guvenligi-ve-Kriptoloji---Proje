import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { describe, it } from "node:test";
import { AES_BENCHMARK_MODES, benchmarkAes, compareOutputs, formatAesTable } from "../../scripts/aes-benchmark.ts";

describe("AES-GCM benchmark", () => {
	it("manual and WebCrypto AES-GCM produce identical output (ciphertext + tag) for the same input", async () => {
		const result = await compareOutputs("Merhaba Dunya");
		assert.equal(result.identical, true);

		// Bağımsız referans: Node'un kendi AES-GCM'i aynı bayt dizisini üretmeli.
		const cipher = createCipheriv(
			"aes-128-gcm",
			Buffer.from(result.keyHex, "hex"),
			Buffer.from(result.nonceHex, "hex"),
		);
		cipher.setAAD(Buffer.from(result.aadUtf8));
		const body = Buffer.concat([cipher.update(result.plaintextUtf8, "utf8"), cipher.final()]);
		const expected = Buffer.concat([body, cipher.getAuthTag()]).toString("hex");
		assert.equal(result.manualHex, expected);
		assert.equal(result.manualHex.length, ("Merhaba Dunya".length + 16) * 2);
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
