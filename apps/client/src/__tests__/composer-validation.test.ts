import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	MAX_ATTACHMENT_SIZE_BYTES,
	MAX_STAGED_ATTACHMENTS,
	validateIncomingFiles,
} from "../features/chat/composer/composer-validation.ts";

function makeMockFile(
	name: string,
	sizeBytes: number,
	type = "text/plain",
): File {
	const file = new File(["x"], name, { type });
	Object.defineProperty(file, "size", {
		value: sizeBytes,
		configurable: true,
	});
	return file;
}

describe("composer-validation", () => {
	it("accepts valid files under the size and count limits", () => {
		const files = [
			makeMockFile("rapor.pdf", 1024 * 512, "application/pdf"),
			makeMockFile("ekran.png", 1024 * 256, "image/png"),
		];
		const result = validateIncomingFiles(files, 0);
		assert.equal(result.accepted.length, 2);
		assert.deepEqual(result.errors, []);
	});

	it("rejects files exceeding the 100 MB limit with a Turkish message", () => {
		const oversized = makeMockFile(
			"yedek.zip",
			MAX_ATTACHMENT_SIZE_BYTES + 1024,
			"application/zip",
		);
		const result = validateIncomingFiles([oversized], 0);
		assert.equal(result.accepted.length, 0);
		assert.equal(result.errors.length, 1);
		assert.match(
			result.errors[0] ?? "",
			/"yedek\.zip" dosyası 100 MB sınırını aşıyor/,
		);
	});

	it("enforces the maximum attachment cap including already staged files", () => {
		const incoming = [
			makeMockFile("a.txt", 100),
			makeMockFile("b.txt", 100),
			makeMockFile("c.txt", 100),
		];
		const result = validateIncomingFiles(incoming, MAX_STAGED_ATTACHMENTS - 2);
		assert.equal(result.accepted.length, 2);
		assert.equal(result.errors.length, 1);
		assert.equal(
			result.errors[0],
			`En fazla ${MAX_STAGED_ATTACHMENTS} dosya eklenebilir.`,
		);
	});

	it("accepts valid files while reporting oversized ones in a mixed batch", () => {
		const files = [
			makeMockFile("ok.png", 4096, "image/png"),
			makeMockFile("dev.bin", MAX_ATTACHMENT_SIZE_BYTES + 1024 * 1024),
			makeMockFile("not.txt", 512),
		];
		const result = validateIncomingFiles(files, 0);
		assert.deepEqual(
			result.accepted.map((file) => file.name),
			["ok.png", "not.txt"],
		);
		assert.equal(result.errors.length, 1);
		assert.match(result.errors[0] ?? "", /"dev\.bin"/);
	});
});
