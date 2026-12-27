import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	DEFAULT_MAX_FULL_RES_BLOB_BYTES,
	getTransferBlobCacheStats,
	getTransferPreviewUrl,
	hasTransferBlobUrl,
	revokeTransferBlobs,
	setMaxFullResBlobBytes,
	storeTransferObjectUrl,
	touchTransferBlob,
} from "../features/files/store/transfer-blob-registry.ts";

describe("transfer-blob-registry LRU byte budget", () => {
	const originalCreateObjectURL = URL.createObjectURL;
	const originalRevokeObjectURL = URL.revokeObjectURL;
	let seq = 0;
	let revokedUrls: string[] = [];

	beforeEach(() => {
		seq = 0;
		revokedUrls = [];
		URL.createObjectURL = () => `blob:test-${++seq}`;
		URL.revokeObjectURL = (url: string) => {
			revokedUrls.push(url);
		};
		setMaxFullResBlobBytes(DEFAULT_MAX_FULL_RES_BLOB_BYTES);
	});

	afterEach(() => {
		revokeTransferBlobs(["a", "b", "c", "d"]);
		setMaxFullResBlobBytes(DEFAULT_MAX_FULL_RES_BLOB_BYTES);
		URL.createObjectURL = originalCreateObjectURL;
		URL.revokeObjectURL = originalRevokeObjectURL;
	});

	it("evicts oldest full-resolution blobs when byte budget is exceeded", () => {
		setMaxFullResBlobBytes(100);

		storeTransferObjectUrl(
			"a",
			new File([new Uint8Array(40)], "a.bin", {
				type: "application/octet-stream",
			}),
			"application/octet-stream",
		);
		storeTransferObjectUrl(
			"b",
			new File([new Uint8Array(40)], "b.bin", {
				type: "application/octet-stream",
			}),
			"application/octet-stream",
		);
		storeTransferObjectUrl(
			"c",
			new File([new Uint8Array(40)], "c.bin", {
				type: "application/octet-stream",
			}),
			"application/octet-stream",
		);

		assert.equal(hasTransferBlobUrl("a"), false);
		assert.equal(hasTransferBlobUrl("b"), true);
		assert.equal(hasTransferBlobUrl("c"), true);
		assert.deepEqual(revokedUrls, ["blob:test-1"]);

		const stats = getTransferBlobCacheStats();
		assert.equal(stats.totalFullResBytes, 80);
		assert.equal(stats.fullResCount, 2);
	});

	it("respects LRU recency via touchTransferBlob", () => {
		setMaxFullResBlobBytes(100);

		storeTransferObjectUrl(
			"a",
			new File([new Uint8Array(45)], "a.png", { type: "image/png" }),
			"image/png",
		);
		storeTransferObjectUrl(
			"b",
			new File([new Uint8Array(45)], "b.png", { type: "image/png" }),
			"image/png",
		);

		// Promote "a" so "b" becomes the oldest unused entry
		touchTransferBlob("a");

		storeTransferObjectUrl(
			"c",
			new File([new Uint8Array(45)], "c.png", { type: "image/png" }),
			"image/png",
		);

		assert.equal(getTransferPreviewUrl("a"), "blob:test-1");
		assert.equal(getTransferPreviewUrl("b"), undefined);
		assert.equal(getTransferPreviewUrl("c"), "blob:test-3");
		assert.deepEqual(revokedUrls, ["blob:test-2"]);
		assert.equal(getTransferBlobCacheStats().totalFullResBytes, 90);
	});

	it("never evicts the entry currently being inserted even if larger than budget", () => {
		setMaxFullResBlobBytes(50);

		storeTransferObjectUrl(
			"a",
			new File([new Uint8Array(30)], "a.bin", {
				type: "application/octet-stream",
			}),
			"application/octet-stream",
		);
		storeTransferObjectUrl(
			"b",
			new File([new Uint8Array(80)], "b.bin", {
				type: "application/octet-stream",
			}),
			"application/octet-stream",
		);

		assert.equal(hasTransferBlobUrl("a"), false);
		assert.equal(hasTransferBlobUrl("b"), true);
		assert.equal(getTransferBlobCacheStats().totalFullResBytes, 80);
	});
});
