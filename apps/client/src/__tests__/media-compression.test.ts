import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	processAndCompressBanner,
	ROOM_BANNER_CONFIG,
} from "../features/rooms/lib/banner-compression.ts";
import {
	AVATAR_CONFIG,
	processAndCompressAvatar,
} from "../features/session/lib/avatar-compression.ts";

function makeSizedFile(name: string, sizeBytes: number, type: string): File {
	const file = new File(["stub"], name, { type });
	Object.defineProperty(file, "size", {
		value: sizeBytes,
		configurable: true,
	});
	return file;
}

describe("media-compression validation", () => {
	it("rejects non-image banner uploads with a Turkish error", async () => {
		const invalid = makeSizedFile("dokuman.pdf", 1024, "application/pdf");
		await assert.rejects(
			() => processAndCompressBanner(invalid),
			/Desteklenmeyen görsel biçimi/,
		);
	});

	it("rejects oversized banner uploads above 8 MB", async () => {
		const oversized = makeSizedFile(
			"afis.png",
			ROOM_BANNER_CONFIG.MAX_UPLOAD_BYTES + 1024,
			"image/png",
		);
		await assert.rejects(
			() => processAndCompressBanner(oversized),
			/Görsel çok büyük/,
		);
	});

	it("rejects non-image avatar uploads with a Turkish error", async () => {
		const invalid = makeSizedFile("arsiv.zip", 2048, "application/zip");
		await assert.rejects(
			() => processAndCompressAvatar(invalid),
			/Desteklenmeyen görsel biçimi/,
		);
	});

	it("rejects oversized avatar uploads above 5 MB", async () => {
		const oversized = makeSizedFile(
			"avatar.webp",
			AVATAR_CONFIG.MAX_UPLOAD_BYTES + 512,
			"image/webp",
		);
		await assert.rejects(
			() => processAndCompressAvatar(oversized),
			/Görsel çok büyük/,
		);
	});
});
