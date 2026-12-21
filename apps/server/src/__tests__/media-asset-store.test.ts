import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION } from "@kripto/protocol";
import { ServerApp } from "../server-app.ts";
import {
  detectImageFormat,
  MAX_AVATAR_BYTES,
  MAX_BANNER_BYTES,
  MediaAssetError,
  MediaAssetStore,
} from "../store/media-asset-store.ts";
import { createTestServerIdentity } from "./test-helpers.ts";

// Valid 1x1 transparent PNG
const TINY_PNG = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
const TINY_PNG_DATA_URL = `data:image/png;base64,${Buffer.from(TINY_PNG).toString("base64")}`;

// Minimal valid WebP header (RIFF....WEBP)
const TINY_WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56,
  0x50, 0x38, 0x20,
]);

// Minimal valid JPEG SOI + APP0 prefix
const TINY_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

// Minimal valid GIF89a header
const TINY_GIF = new Uint8Array(Buffer.from("GIF89a\x01\x00\x01\x00", "latin1"));

describe("MediaAssetStore", () => {
  it("detects PNG, JPEG, WebP, and GIF by magic bytes and rejects SVG/HTML/garbage", () => {
    assert.deepEqual(detectImageFormat(TINY_PNG), {
      contentType: "image/png",
      extension: "png",
    });
    assert.deepEqual(detectImageFormat(TINY_JPEG), {
      contentType: "image/jpeg",
      extension: "jpg",
    });
    assert.deepEqual(detectImageFormat(TINY_WEBP), {
      contentType: "image/webp",
      extension: "webp",
    });
    assert.deepEqual(detectImageFormat(TINY_GIF), {
      contentType: "image/gif",
      extension: "gif",
    });
    assert.equal(
      detectImageFormat(new TextEncoder().encode("<svg><script>x</script></svg>")),
      null,
    );
    assert.equal(
      detectImageFormat(new TextEncoder().encode("<html>nope</html>")),
      null,
    );
    assert.equal(detectImageFormat(new Uint8Array([0, 0, 0, 0])), null);
  });

  it("content-addresses assets by SHA-256 hash and enforces max byte limits", async () => {
    const store = new MediaAssetStore();
    const first = await store.storeBytes("avatars", TINY_PNG);
    const second = await store.storeBytes("avatars", TINY_PNG);
    assert.equal(first.url, second.url);
    assert.match(first.url, /^\/avatars\/[0-9a-f]{32}\.png$/);
    assert.equal(store.size, 1);

    const banner = await store.storeBytes("banners", TINY_WEBP);
    assert.match(banner.url, /^\/banners\/[0-9a-f]{32}\.webp$/);

    const oversizedAvatar = new Uint8Array(MAX_AVATAR_BYTES + 1);
    oversizedAvatar.set(TINY_PNG, 0);
    await assert.rejects(
      store.storeBytes("avatars", oversizedAvatar),
      (err: unknown) =>
        err instanceof MediaAssetError && err.code === "TOO_LARGE",
    );

    const oversizedBanner = new Uint8Array(MAX_BANNER_BYTES + 1);
    oversizedBanner.set(TINY_WEBP, 0);
    await assert.rejects(
      store.storeBytes("banners", oversizedBanner),
      (err: unknown) =>
        err instanceof MediaAssetError && err.code === "TOO_LARGE",
    );

    await assert.rejects(
      store.ingestUrl("avatars", "data:image/png;base64,AAAA"),
      (err: unknown) =>
        err instanceof MediaAssetError && err.code === "INVALID_IMAGE",
    );
  });
});

describe("ServerApp HTTP media asset endpoints & WS integration", () => {
  it("uploads and serves immutable avatars and banners over HTTP and keeps WS payloads free of Base64", async () => {
    const storageDir = await mkdtemp(join(tmpdir(), "kripto-media-"));
    const { serverIdentity } = await createTestServerIdentity();
    const app = new ServerApp({
      port: 0,
      host: "127.0.0.1",
      storageDir,
      serverIdentity,
    });
    await app.start();
    const port = app.getBoundPort();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. HTTP POST /avatars -> 201 + relative URL
      const uploadRes = await fetch(`${baseUrl}/avatars`, {
        method: "POST",
        headers: { "Content-Type": "image/png" },
        body: TINY_PNG,
      });
      assert.equal(uploadRes.status, 201);
      assert.equal(uploadRes.headers.get("x-content-type-options"), "nosniff");
      const uploaded = (await uploadRes.json()) as {
        url: string;
        contentType: string;
        sizeBytes: number;
      };
      assert.match(uploaded.url, /^\/avatars\/[0-9a-f]{32}\.png$/);
      assert.equal(uploaded.contentType, "image/png");
      assert.equal(uploaded.sizeBytes, TINY_PNG.byteLength);

      // 2. HTTP GET serves exact bytes with immutable Cache-Control and nosniff
      const getRes = await fetch(`${baseUrl}${uploaded.url}`);
      assert.equal(getRes.status, 200);
      assert.equal(getRes.headers.get("content-type"), "image/png");
      assert.equal(
        getRes.headers.get("cache-control"),
        "public, max-age=31536000, immutable",
      );
      assert.equal(getRes.headers.get("x-content-type-options"), "nosniff");
      const fetchedBytes = new Uint8Array(await getRes.arrayBuffer());
      assert.deepEqual(fetchedBytes, TINY_PNG);

      // 3. Rejects fake/SVG uploads (400) and oversized uploads (413)
      const svgRes = await fetch(`${baseUrl}/banners`, {
        method: "POST",
        headers: { "Content-Type": "image/svg+xml" },
        body: new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
      });
      assert.equal(svgRes.status, 400);

      const bigBanner = new Uint8Array(MAX_BANNER_BYTES + 16);
      bigBanner.set(TINY_WEBP, 0);
      const tooBigRes = await fetch(`${baseUrl}/banners`, {
        method: "POST",
        headers: { "Content-Type": "image/webp" },
        body: bigBanner,
      });
      assert.equal(tooBigRes.status, 413);

      // 4. Rejects path traversal attempts with 404
      const traversalRes = await fetch(`${baseUrl}/avatars/../../etc/passwd`);
      assert.equal(traversalRes.status, 404);

      // 5. WS room.create & room.list / room.preview carry relative /banners/... URLs (no Base64)
      const ws = new WebSocket(`ws://127.0.0.1:${port}/?clientId=u1&name=Ada`);
      await new Promise<void>((resolve, reject) => {
        ws.once("open", () => resolve());
        ws.once("error", reject);
      });

      const sendReq = (id: string, type: string, data: unknown) =>
        new Promise<{ ok: boolean; data: any }>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`Timeout waiting for ${id}`)),
            3000,
          );
          const onMsg = (raw: Buffer) => {
            const env = JSON.parse(raw.toString("utf8"));
            if (env.kind === "res" && env.re === id) {
              clearTimeout(timer);
              ws.off("message", onMsg);
              resolve(env);
            }
          };
          ws.on("message", onMsg);
          ws.send(
            JSON.stringify({
              v: PROTOCOL_VERSION,
              kind: "req",
              id,
              type,
              ts: Date.now(),
              data,
            }),
          );
        });

      const createRes = await sendReq("c1", "room.create", {
        name: "Banner Odası",
        mode: "INSECURE",
        visibility: "public",
        bannerImageUrl: TINY_PNG_DATA_URL,
      });
      assert.equal(createRes.ok, true);
      const bannerUrl: string = createRes.data.room.bannerImageUrl;
      assert.match(bannerUrl, /^\/banners\/[0-9a-f]{32}\.png$/);

      const listRes = await sendReq("l1", "room.list", {});
      assert.equal(listRes.ok, true);
      assert.equal(listRes.data.rooms[0].bannerImageUrl, bannerUrl);

      const previewRes = await sendReq("p1", "room.preview", {
        roomId: createRes.data.room.id,
      });
      assert.equal(previewRes.ok, true);
      assert.equal(previewRes.data.room.bannerImageUrl, bannerUrl);

      // Banner stored via WS is immediately fetchable over HTTP
      const bannerHttpRes = await fetch(`${baseUrl}${bannerUrl}`);
      assert.equal(bannerHttpRes.status, 200);
      assert.deepEqual(
        new Uint8Array(await bannerHttpRes.arrayBuffer()),
        TINY_PNG,
      );

      ws.close();
    } finally {
      await app.stop();
      await rm(storageDir, { recursive: true, force: true });
    }
  });
});
