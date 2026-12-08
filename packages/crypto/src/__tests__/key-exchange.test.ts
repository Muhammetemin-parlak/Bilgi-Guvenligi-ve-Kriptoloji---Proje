import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createEcdhSession,
  createDh2048Session,
  encryptTextAes128Cbc,
  decryptTextAes128Cbc,
} from "../index.ts";

describe("@kripto/crypto - ECDH (P-256) & DH-2048 Anahtar Değişimi", () => {
  it("ECDH (P-256) ile iki taraf aynı ortak sırrı ve aynı AES-128 anahtarını türetir", () => {
    const alice = createEcdhSession();
    const bob = createEcdhSession();
    const salt = new Uint8Array(32).fill(11);

    const aliceSecret = alice.computeSharedSecret(bob.getPublicKeyBase64());
    const bobSecret = bob.computeSharedSecret(alice.getPublicKeyBase64());

    assert.equal(aliceSecret.byteLength, 32);
    assert.deepEqual(aliceSecret, bobSecret);

    const aliceAesKey = alice.deriveSessionKey(bob.getPublicKeyBase64(), salt);
    const bobAesKey = bob.deriveSessionKey(alice.getPublicKeyBase64(), salt);

    assert.equal(aliceAesKey.byteLength, 16);
    assert.deepEqual(aliceAesKey, bobAesKey);

    // Türetilen anahtarla uçtan uca mesaj şifreleme ve çözme
    const encrypted = encryptTextAes128Cbc("ECDH ile korunan gizli mesaj", aliceAesKey);
    const decrypted = decryptTextAes128Cbc(encrypted, bobAesKey);
    assert.equal(decrypted, "ECDH ile korunan gizli mesaj");
  });

  it("DH-2048 (modp14) ile iki taraf aynı 2048-bit ortak sırrı ve AES-128 anahtarını türetir", () => {
    const alice = createDh2048Session();
    const bob = createDh2048Session();
    const salt = new Uint8Array(32).fill(22);

    assert.equal(alice.getPrimeHex().length, 512); // 2048 bit = 256 bayt = 512 hex karakter

    const aliceSecret = alice.computeSharedSecret(bob.getPublicKeyBase64());
    const bobSecret = bob.computeSharedSecret(alice.getPublicKeyBase64());

    assert.deepEqual(aliceSecret, bobSecret);

    const aliceAesKey = alice.deriveSessionKey(bob.getPublicKeyBase64(), salt);
    const bobAesKey = bob.deriveSessionKey(alice.getPublicKeyBase64(), salt);

    assert.equal(aliceAesKey.byteLength, 16);
    assert.deepEqual(aliceAesKey, bobAesKey);

    const encrypted = encryptTextAes128Cbc("DH-2048 ile korunan gizli mesaj", aliceAesKey);
    const decrypted = decryptTextAes128Cbc(encrypted, bobAesKey);
    assert.equal(decrypted, "DH-2048 ile korunan gizli mesaj");
  });

  it("geçersiz veya bozuk açık anahtar verildiğinde hata fırlatır", () => {
    const aliceEcdh = createEcdhSession();
    assert.throws(() => aliceEcdh.computeSharedSecret("gecersiz-base64-anahtar"));

    const aliceDh = createDh2048Session();
    assert.throws(() => aliceDh.computeSharedSecret(""));
  });
});