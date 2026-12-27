import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { verifyEcdsaP256Sha256Base64 } from "@kripto/crypto";
import { loadServerConfig } from "../core/config.ts";
import { loadServerIdentityFromFiles } from "../core/server-identity.ts";
import { createTestServerIdentity } from "./test-helpers.ts";

const tempDirs: string[] = [];
after(async () => {
  for (const dir of tempDirs) {
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe("ServerConfig env parsing", () => {
  it("returns documented defaults when env vars are unset", () => {
    const cfg = loadServerConfig({});
    assert.equal(cfg.port, 3001);
    assert.equal(cfg.host, "0.0.0.0");
    assert.equal(cfg.serverCertPath, "apps/server/certs/dev-server-cert.json");
    assert.equal(cfg.serverPrivateKeyPath, ".local/dev-server-private-key.jwk");
    assert.equal(cfg.maxFileBytes, 26_214_400);
    assert.equal(cfg.maxTotalStorageBytes, 500 * 1024 * 1024);
    assert.equal(cfg.maxTotalChunks, 512);
    assert.equal(cfg.maxFrameBytes, 262_144);
  });

  it("parses valid overrides and rejects invalid env values", () => {
    const cfg = loadServerConfig({
      PORT: "4000",
      HOST: "127.0.0.1",
      STORAGE_DIR: "/tmp/files",
      KRIPTO_SERVER_CERT_PATH: "custom/cert.json",
      KRIPTO_SERVER_PRIVATE_KEY_PATH: "custom/key.jwk",
      KRIPTO_MAX_FILE_BYTES: "1024",
      KRIPTO_MAX_TOTAL_STORAGE_BYTES: "4096",
      KRIPTO_MAX_TOTAL_CHUNKS: "8",
      KRIPTO_MAX_FRAME_BYTES: "65536",
    });
    assert.equal(cfg.port, 4000);
    assert.equal(cfg.host, "127.0.0.1");
    assert.equal(cfg.storageDir, "/tmp/files");
    assert.equal(cfg.maxFileBytes, 1024);
    assert.equal(cfg.maxTotalStorageBytes, 4096);
    assert.equal(cfg.maxTotalChunks, 8);
    assert.equal(cfg.maxFrameBytes, 65_536);

    assert.throws(() => loadServerConfig({ KRIPTO_MAX_FILE_BYTES: "0" }));
    assert.throws(() =>
      loadServerConfig({ KRIPTO_MAX_TOTAL_STORAGE_BYTES: "0" }),
    );
    assert.throws(() => loadServerConfig({ KRIPTO_MAX_TOTAL_CHUNKS: "-1" }));
    assert.throws(() =>
      loadServerConfig({ KRIPTO_MAX_FRAME_BYTES: "999999999" }),
    );
  });
});

describe("loadServerIdentityFromFiles fail-fast validation", () => {
  it("loads a valid cert + private JWK pair and signs bytes verifiably", async () => {
    const dir = await makeTempDir("kripto-id-ok-");
    const bundle = await createTestServerIdentity();
    const certPath = path.join(dir, "cert.json");
    const keyPath = path.join(dir, "key.jwk");
    await writeFile(certPath, JSON.stringify(bundle.serverIdentity.cert));
    await writeFile(keyPath, JSON.stringify(bundle.serverPrivateKeyJwk));

    const loaded = await loadServerIdentityFromFiles(certPath, keyPath);
    assert.deepEqual(loaded.cert, bundle.serverIdentity.cert);

    const payload = new TextEncoder().encode("test-payload");
    const sig = await loaded.signBytes(payload);
    assert.equal(sig.byteLength, 64);
    assert.equal(
      await verifyEcdsaP256Sha256Base64(
        loaded.cert.publicKeyBase64,
        payload,
        Buffer.from(sig).toString("base64"),
      ),
      true,
    );
  });

  it("rejects missing private key file", async () => {
    const dir = await makeTempDir("kripto-id-missing-");
    const bundle = await createTestServerIdentity();
    const certPath = path.join(dir, "cert.json");
    await writeFile(certPath, JSON.stringify(bundle.serverIdentity.cert));
    await assert.rejects(
      () => loadServerIdentityFromFiles(certPath, path.join(dir, "missing.jwk")),
      /Sunucu özel anahtarı dosyası okunamadı/,
    );
  });

  it("rejects embedded privateKeyJwk inside public certificate JSON", async () => {
    const dir = await makeTempDir("kripto-id-embedded-");
    const bundle = await createTestServerIdentity();
    const certPath = path.join(dir, "cert.json");
    const keyPath = path.join(dir, "key.jwk");
    await writeFile(
      certPath,
      JSON.stringify({
        ...bundle.serverIdentity.cert,
        privateKeyJwk: bundle.serverPrivateKeyJwk,
      }),
    );
    await writeFile(keyPath, JSON.stringify(bundle.serverPrivateKeyJwk));

    await assert.rejects(
      () => loadServerIdentityFromFiles(certPath, keyPath),
      /privateKeyJwk/,
    );
  });

  it("rejects mismatched private key JWK for certificate public key", async () => {
    const dir = await makeTempDir("kripto-id-mismatch-");
    const b1 = await createTestServerIdentity();
    const b2 = await createTestServerIdentity();
    const certPath = path.join(dir, "cert.json");
    const keyPath = path.join(dir, "key.jwk");
    await writeFile(certPath, JSON.stringify(b1.serverIdentity.cert));
    await writeFile(keyPath, JSON.stringify(b2.serverPrivateKeyJwk));

    await assert.rejects(
      () => loadServerIdentityFromFiles(certPath, keyPath),
      /eşleşmiyor/,
    );
  });

  it("rejects expired certificates", async () => {
    const dir = await makeTempDir("kripto-id-expired-");
    const bundle = await createTestServerIdentity();
    const certPath = path.join(dir, "cert.json");
    const keyPath = path.join(dir, "key.jwk");
    await writeFile(certPath, JSON.stringify(bundle.serverIdentity.cert));
    await writeFile(keyPath, JSON.stringify(bundle.serverPrivateKeyJwk));

    await assert.rejects(
      () =>
        loadServerIdentityFromFiles(
          certPath,
          keyPath,
          bundle.serverIdentity.cert.expiresAt + 1_000,
        ),
      /süresi dolmuş/,
    );
  });
});
