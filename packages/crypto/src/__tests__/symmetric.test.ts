import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  deriveAes128Key,
  encryptAes128Cbc,
  decryptAes128Cbc,
  encryptTextAes128Cbc,
  decryptTextAes128Cbc,
} from "../index.ts";

describe("@kripto/crypto - HKDF-SHA256 & AES-128-CBC", () => {
  it("aynı ortak sırdan deterministik 16 baytlık AES-128 anahtarı türetir", () => {
    const secret = new TextEncoder().encode("ortak-sir-ornek-32-bayt-uzunluk!");
    const salt = new Uint8Array(32).fill(7);

    const key1 = deriveAes128Key(secret, salt);
    const key2 = deriveAes128Key(secret, salt);

    assert.equal(key1.byteLength, 16);
    assert.deepEqual(key1, key2);
  });

  it("UTF-8 metni şifreler ve aynı anahtarla birebir çözer", () => {
    const key = deriveAes128Key(new TextEncoder().encode("gizli-anahtar-materyali"));
    const message = "Merhaba Kripto! Türkçe karakter testi: ğüşıöç 12345";

    const encrypted = encryptTextAes128Cbc(message, key);
    assert.equal(encrypted.ivHex.length, 32);

    const decrypted = decryptTextAes128Cbc(encrypted, key);
    assert.equal(decrypted, message);
  });

  it("boş metin ve tam 16 bayt blok hizalı veride PKCS#7 dolgusunu doğru işler", () => {
    const key = deriveAes128Key(new TextEncoder().encode("pkcs7-sinir-testi"));

    const emptyEnc = encryptTextAes128Cbc("", key);
    assert.equal(decryptTextAes128Cbc(emptyEnc, key), "");

    const exactBlock = "0123456789ABCDEF";
    const blockEnc = encryptTextAes128Cbc(exactBlock, key);
    assert.equal(decryptTextAes128Cbc(blockEnc, key), exactBlock);
  });

  it("64 KiB ikili (binary) dosya parçasını kayıpsız şifreler ve çözer", () => {
    const key = deriveAes128Key(new TextEncoder().encode("dosya-transfer-anahtari"));
    const chunk = new Uint8Array(64 * 1024);
    for (let i = 0; i < chunk.length; i++) {
      chunk[i] = i % 256;
    }

    const encrypted = encryptAes128Cbc(chunk, key);
    const decrypted = decryptAes128Cbc(encrypted, key);

    assert.deepEqual(decrypted, chunk);
  });

  it("yanlış anahtarla çözmeye çalışıldığında hata fırlatır", () => {
    const rightKey = deriveAes128Key(new TextEncoder().encode("dogru-sir"));
    const wrongKey = deriveAes128Key(new TextEncoder().encode("yanlis-sir"));

    const encrypted = encryptTextAes128Cbc("Gizli mesaj içeriği", rightKey);
    assert.throws(() => decryptTextAes128Cbc(encrypted, wrongKey));
  });
});