# @kripto/crypto

Güvenli haberleşme projesinin kriptografi paketi. Hem tarayıcıda (istemci) hem Node.js'te (sunucu) aynı kaynakla
çalışır: yalnızca WebCrypto (`crypto.subtle`) kullanır, `Buffer` ya da `node:crypto` içermez. Tek istisna
`@noble/post-quantum` (Kyber / ML-KEM-768).

```powershell
pnpm --filter @kripto/crypto test           # 147 test
pnpm --filter @kripto/crypto typecheck
pnpm --filter @kripto/crypto benchmark      # anahtar değişimi tablosu  -> reports/benchmark-results.md
pnpm --filter @kripto/crypto benchmark:aes  # MANUAL / LIBRARY AES-GCM  -> reports/aes-benchmark-results.md
pnpm --filter @kripto/crypto trust:generate # geliştirme Root CA + sunucu sertifikası (tek seferlik, aşağıya bakın)
```

## 1. Simetrik şifreleme: AES-128-GCM

| | |
|---|---|
| Anahtar | 16 bayt (`AES_KEY_LENGTH_BYTES`) |
| Nonce | **12 bayt**, her şifrelemede CSPRNG ile taze (`CipherEngine.generateNonce()`). Aynı (anahtar, nonce) çiftini iki kez kullanmak GCM'i tamamen kırar. |
| Etiket | 16 bayt, şifreli verinin sonuna eklenir |
| Çıktı | `ciphertext ‖ tag` (protokolde `payload` alanı) |
| AAD | Doğrulanan ama şifrelenmeyen ek veri; zarf alanlarını (messageId, from, roomId, seq ...) şifreli veriye bağlar. AAD baytlarını `@kripto/protocol` üretir, bu paket yalnızca ham baytı alır. |

```ts
const engine = new CipherEngine("LIBRARY");            // ya da "MANUAL"
const nonce = engine.generateNonce();                   // 12 bayt
const sealed = await engine.encrypt(plain, key, nonce, aad);          // 5. parametre: çağrı başına motor ("MANUAL" | "LIBRARY")
const plain2 = await engine.decrypt(sealed, key, nonce, aad);         // hata: AesDecryptError (code: "DECRYPT_FAILED")
```

İki motor aynı girdide **bayt bayt aynı** çıktıyı verir (testlerle 0 B ile 1 MiB arasında doğrulanır):

- `MANUAL`: kütüphanesiz saf TypeScript. Blok şifreleme çekirdeği (`aes.ts`, FIPS-197) üstüne CTR modu ve
  GF(2^128) üzerinde GHASH (`aes-gcm.ts`, NIST SP 800-38D). Etiket **önce** sabit zamanlı karşılaştırılır;
  doğrulanmadan hiçbir düz metin üretilmez.
- `LIBRARY`: WebCrypto `AES-GCM`, `tagLength: 128`.

Çözme hatalarının hepsi (bozuk etiket, yanlış anahtar/nonce/AAD, kısa girdi) aynı `AesDecryptError`'dır ve
mesajı düz metin içermez. Doğrulama: NIST/McGrew-Viega test case 1-4, Node'un AES-GCM'i ile çapraz kontrol,
şifreli verinin ve etiketin **her bitinin** çevrilmesi.

**Bilinen sınırlamalar (bilerek böyle):**

- `MANUAL` motor **eğitim amaçlıdır**. S-box tablosu veriye bağlı dizinle okunduğu için önbellek zamanlaması
  (cache-timing) saldırılarına karşı sabit zamanlı DEĞİLDİR; etiket karşılaştırması ve GHASH çarpımı sabit zamanlıdır.
  Gerçek veri koruması için `LIBRARY` (donanım destekli) motor kullanılmalıdır. Hız farkı da bundan gelir:
  1 MiB için MANUAL ~650 ms, LIBRARY ~1 ms (`reports/aes-benchmark-results.md`).
- Aynı (anahtar, nonce) çiftinin tekrar kullanılmaması **çağıranın sorumluluğundadır**: motor nonce sayacı tutmaz.
  Bu yüzden her şifrelemede `generateNonce()` çağrılır ve sunucu/istemci `seq` sayaçlarını AAD'ye bağlar.
- Motor adı yalnızca `"MANUAL"` ya da `"LIBRARY"` olabilir; başka bir değer `RangeError` verir (sessizce
  LIBRARY'ye düşmez).
- ECDSA imzaları biçimsel olarak değiştirilebilir (`s` ile `n-s` ikisi de geçerlidir). Protokol imzanın kendisini
  kimlik olarak kullanmaz, yalnızca imzalanan baytları doğrular; bu yüzden bu durum bir açık oluşturmaz.

## 2. Oturum anahtarı: nonce bağlı HKDF

```ts
// salt = clientNonce (32 B) || serverNonce (32 B)  -> ham 64 bayt (string birleştirme DEĞİL)
// info = buildHkdfInfo(method, clientId)           -> "kripto-v1:enc:<yöntem>:<clientId>"
const key = await orchestrator.deriveAesKey(rawSecret, salt, info);   // 16 bayt
```

`salt` tam 64 bayt değilse ya da `info` boşsa `RangeError` fırlatır (eski `clientId` tuzu artık kullanılamaz).
Eski `secure-chat-v1:` öneki kaldırıldı. El sıkışma nonce'ları (32 B) ile GCM nonce'u (12 B) farklı şeylerdir.

## 3. Anahtar değişimi

`KeyExchangeOrchestrator`: RSA-2048 (OAEP SHA-256), DH-2048 (RFC 3526 Grup 14), ECDH (P-256), KYBER-768 (ML-KEM).
Arayüz ve ağ boyutları `docs/protocol.md` ile aynıdır; ölçümler `reports/benchmark-results.md` içindedir.

## 4. İmza, sertifika ve güven kökü (ECDSA P-256 + SHA-256)

- Açık anahtar: 65 bayt SEC1 (`0x04 ‖ X ‖ Y`), Base64. İmza: 64 bayt IEEE P1363 (`r ‖ s`), Base64 (DER değil).
- `verifyEcdsaP256Sha256Base64(publicKeyBase64, bytes, signatureBase64)` geçersiz her girdi için `false` döner,
  asla istisna fırlatmaz (fail closed).
- `verifyCanonicalCertificate(cert, { trustedRootPublicKeyBase64, expectedIssuer, expectedRole })`: sıra
  biçim → veren → rol → açık anahtar → imza → geçerlilik süresi. Her hata `InvalidCertificateError` (`INVALID_CERT`).
  Güven **yalnızca** istemciye derlenmiş `DEV_ROOT_CA_PUBLIC_KEY_BASE64` ile kurulur; sertifikanın kendi `issuer`
  alanına bakılarak başka bir anahtar kabul edilmez.
- `buildCanonicalCertificateBytes` imzalanan baytları üretir ve `@kripto/protocol`'ün `buildCertificateSigningBytes`
  çıktısıyla birebir aynı olduğu bir testle korunur.

### `trust:generate` (tek seferlik)

```powershell
pnpm --filter @kripto/crypto trust:generate --out-dir .local
```

| Dosya | Durum |
|---|---|
| `src/certificates/dev-trust-anchor.ts` | AÇIK, repoya girer. Pinlenen Root CA açık anahtarı. |
| `certs/dev-server-cert.json` | AÇIK, repoya girer. Root CA'nın imzaladığı sunucu sertifikası (özel anahtar içermez). Sunucunun beklediği `apps/server/certs/dev-server-cert.json` yoluna kopyalanır ya da `--cert-out` ile doğrudan oraya yazılır. |
| `.local/dev-root-ca-private-key.jwk` | **GİZLİ.** Yalnızca anahtarı üreten kişide kalır. |
| `.local/dev-server-private-key.jwk` | **GİZLİ.** Sunucuyu çalıştıran kişiye Git dışı bir yoldan iletilir (sohbete/e-postaya yapıştırılmaz). |

Betik güvenlik için: var olan dosyaların üzerine `--force` olmadan yazmaz (yeniden üretmek paylaşılmış sunucu
anahtarını ve istemcilere pinlenmiş kökü geçersiz kılar) ve gizli klasör Git tarafından yok sayılmıyorsa özel
anahtar **yazmaz**. Bu pakette `.gitignore` `.local/` klasörünü gizler. Depo kökündeki `.gitignore` dosyasına da
`.local/` satırı eklenmelidir (sunucunun varsayılan anahtar yolu depo kökündeki `.local/` klasörüdür).

Sunucu tarafında yardımcılar: `importEcdsaP256PrivateKeyJwk` (özel anahtarı yükler), `ecdsaP256PublicKeyRawFromJwk`
(dosyadaki anahtar sertifikadaki açık anahtarla eşleşiyor mu denetimi), `signEcdsaP256Sha256Base64`
(transkript imzası).

## 5. Cihaz kimliği ve dosya yazar imzası

- `generateDeviceIdentity()`: ECDSA P-256 çifti; özel anahtar `extractable: false`. IndexedDB'ye `CryptoKey`
  olarak yazılabilir, ham baytı JavaScript'e asla çıkmaz.
- `signFileAuthorship(privateKey, canonicalBytes)` / `verifyFileAuthorship(publicKeyBase64, canonicalBytes, signatureBase64)`.
  Kanonik baytları `@kripto/protocol`'ün `buildFileAuthorshipSigningBytes` fonksiyonu üretir.
- `fingerprintPublicKeyHex` / `computeDeviceFingerprintHex`: açık anahtarın SHA-256 parmak izi (64 karakter hex).

## 6. Eski API'den geçiş (sunucu tarafı için)

| Eski | Yeni |
|---|---|
| `AES_IV_LENGTH_BYTES` (16) | `AES_GCM_NONCE_LENGTH_BYTES` (12), `AES_GCM_TAG_LENGTH_BYTES` (16) |
| `engine.generateIv()` | `engine.generateNonce()` |
| `engine.encrypt(plain, key, iv, mode?)` | `engine.encrypt(plain, key, nonce, aad, mode?)` |
| `engine.decrypt(cipher, key, iv, mode?)` | `engine.decrypt(sealed, key, nonce, aad, mode?)` |
| `deriveAesKey(secret, clientId, method)` | `deriveAesKey(secret, salt64, info)` |
| `aesCbc*`, `pkcs7*`, `webCryptoAesCbc*` | kaldırıldı |
| `AesDecryptError` | aynı ad, aynı kod (`DECRYPT_FAILED`) |
| zarfta `iv` + `mac` | zarfta `nonce` + `seq`; `payload = Base64(ciphertext ‖ tag)` |
