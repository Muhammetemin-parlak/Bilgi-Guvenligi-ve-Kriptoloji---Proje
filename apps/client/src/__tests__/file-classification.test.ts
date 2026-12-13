import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	classifyFile,
	deriveMimeTypeFromFilename,
	EXTENSION_MIME_MAP,
	getFileExtension,
} from "../lib/file-classification.ts";

describe("file classification", () => {
	it("normalizes extensions and derives MIME types", () => {
		assert.equal(getFileExtension("PHOTO.JPEG"), "jpeg");
		assert.equal(getFileExtension("archive.7z"), "7z");
		assert.equal(deriveMimeTypeFromFilename("PHOTO.JPEG"), "image/jpeg");
		assert.equal(
			deriveMimeTypeFromFilename("document.DOCX"),
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		);
		assert.equal(deriveMimeTypeFromFilename("Dockerfile"), "text/x-dockerfile");
		assert.equal(
			deriveMimeTypeFromFilename("unknown.xyz"),
			"application/octet-stream",
		);
	});

	it("provides the expanded MIME map", () => {
		assert.equal(EXTENSION_MIME_MAP.heic, "image/heic");
		assert.equal(EXTENSION_MIME_MAP.jxl, "image/jxl");
		assert.equal(EXTENSION_MIME_MAP["7z"], "application/x-7z-compressed");
		assert.equal(EXTENSION_MIME_MAP.proto, "text/x-protobuf");
		assert.equal(EXTENSION_MIME_MAP.qcow2, "application/x-qemu-disk");
	});

	it("classifies all major category types", () => {
		assert.equal(classifyFile("photo.jxl"), "image");
		assert.equal(classifyFile("clip.m2ts"), "video");
		assert.equal(classifyFile("track.flac"), "audio");
		assert.equal(classifyFile("budget.xlsm"), "spreadsheet");
		assert.equal(classifyFile("bundle.zst"), "archive");
		assert.equal(classifyFile("main.go"), "code");
		assert.equal(classifyFile("slides.pptx"), "document");
		assert.equal(classifyFile("setup.exe"), "file");
	});
});
