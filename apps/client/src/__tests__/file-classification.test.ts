import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	classifyFile,
	deriveMimeTypeFromFilename,
	EXTENSION_MIME_MAP,
	getFileExtension,
	isPreviewableImageFile,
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

	it("identifies browser-previewable images separately from non-web images and archives", () => {
		assert.equal(isPreviewableImageFile("photo.jpg", "image/jpeg"), true);
		assert.equal(
			isPreviewableImageFile("shot.png", "application/octet-stream"),
			true,
		);
		assert.equal(isPreviewableImageFile("anim.webp", ""), true);
		assert.equal(isPreviewableImageFile("banner.avif", "image/avif"), true);
		assert.equal(isPreviewableImageFile("clip.gif", "image/gif"), true);

		assert.equal(
			isPreviewableImageFile("design.psd", "image/vnd.adobe.photoshop"),
			false,
		);
		assert.equal(isPreviewableImageFile("sensor.raw", "image/x-raw"), false);
		assert.equal(
			isPreviewableImageFile("heic-photo.heic", "image/heic"),
			false,
		);
		assert.equal(
			isPreviewableImageFile("report.pdf", "application/pdf"),
			false,
		);
		assert.equal(
			isPreviewableImageFile("bundle.zip", "application/zip"),
			false,
		);
	});
});
