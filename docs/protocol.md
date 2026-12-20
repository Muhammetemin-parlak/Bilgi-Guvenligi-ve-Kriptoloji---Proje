# İletişim ve Kriptografi Protokol Sözleşmesi (v1)

> Bu dosya, **Sunucu (Rol 1)**, **Anahtar Dağıtımı / Kripto (Rol 2)** ve **İstemci (Rol 3)** bileşenlerinin birbirine bağımlı olmadan paralel geliştirilebilmesi için ortak veri formatlarını ve akış kurallarını tanımlar.
> Dil ve framework'ten bağımsızdır.

---

## 1. Bağlantı ve Taşıma Katmanı

- **Protokol:** Şifresiz WebSocket (`ws://`, RFC 6455).
  *(Wireshark paket analizinde Güvensiz ve Güvenli mod farkının görülebilmesi için TLS / `wss://` kullanılmaz.)*
- **Bağlantı Adresi:**
  ```text
  ws://<sunucu-ip>:<port>?clientId=<benzersiz-id>&name=<kullanici-adi>
  ```
- **Çerçeve Kodlaması:** UTF-8 JSON metin çerçeveleri.
- **İkili Veri Kodlaması:** Tüm anahtarlar, nonce değerleri, şifreli veriler, imzalar ve dosya parçaları JSON içinde standart **Base64 (RFC 4648, `=` dolgulu)** olarak taşınır.
- **Maksimum Çerçeve Boyutu:** Sunucu tarafında tek çerçeve için üst sınır önerisi **1 MB** (dosyalar 64 KB'lık parçalar halinde gönderildiği için yeterlidir).

---

## 2. Temel Zarf Formatı (Envelope v1)

Tüm WebSocket mesajları aşağıdaki 3 zarf türünden biri olmalıdır:

### 2.1. İstek (`req` — İstemci → Sunucu)
```json
{
  "v": 1,
  "kind": "req",
  "id": "r1",
  "type": "<komut-adi>",
  "ts": 1733000000000,
  "data": {}
}
```
- `id`: Bağlantı içinde benzersiz istek kimliği (`r1`, `r2`, ...). Sunucu cevabını aynı kimlikle eşleştirir.

### 2.2. Yanıt (`res` — Sunucu → İstemci)
Başarılı yanıt (aynı zamanda ACK / alındı onayı görevi görür):
```json
{
  "v": 1,
  "kind": "res",
  "re": "r1",
  "ok": true,
  "data": {}
}
```
Hata yanıtı:
```json
{
  "v": 1,
  "kind": "res",
  "re": "r1",
  "ok": false,
  "error": {
    "code": "INVALID_PAYLOAD",
    "message": "Açıklayıcı hata mesajı"
  }
}
```

### 2.3. Anlık Bildirim (`push` — Sunucu → İstemci)
```json
{
  "v": 1,
  "kind": "push",
  "type": "<olay-adi>",
  "ts": 1733000000500,
  "data": {}
}
```

### Standart Hata Kodları (`error.code`)

| Kod | Anlamı |
| :--- | :--- |
| `BAD_FRAME` | Geçersiz JSON veya eksik zarf alanı |
| `UNKNOWN_TYPE` | Tanımsız `type` değeri |
| `INVALID_PAYLOAD` | `data` alanları eksik veya hatalı tipte |
| `HANDSHAKE_REQUIRED` | Güvenli mod mesajı için önce el sıkışma tamamlanmalı |
| `MODE_MISMATCH` | Güvenli mod oturumuna şifresiz paket gönderildi |
| `DECRYPT_FAILED` | AES-GCM etiketi/AAD doğrulaması başarısız veya beklenmeyen `seq` (tekrar oynatma/sıra bozulması) |
| `INVALID_CERT` | Sunucu sertifikası pinlenmiş Root CA ile doğrulanamadı (geçersiz/süresi dolmuş) |
| `INVALID_SIGNATURE` | İmza doğrulanamadı (el sıkışma transkripti veya dosya yazar imzası) |
| `TARGET_NOT_FOUND` | Hedef istemci bağlı değil |
| `FILE_HASH_MISMATCH` | Birleştirilen dosyanın SHA-256 özeti uyuşmuyor |

---

## 3. Sabit Değerler ve Kriptografik Format Sözleşmesi

### 3.1. Çalışma Modları ve Yöntem Adları
- **Modlar (`mode`):** `"INSECURE"` | `"SECURE"`
- **Anahtar Değişimi Yöntemleri (`method`):** `"RSA-2048"` | `"DH-2048"` | `"ECDH"` | `"KYBER-768"`
- **AES Motorları (istemci/sunucu içi seçim):** `"MANUAL"` | `"LIBRARY"`

### 3.2. Anahtar Değişimi Ağ (Wire) Formatları

| Yöntem | Standart / Parametre | Ağda Gönderilen Veri Formatı (Base64 öncesi ham bayt) |
| :--- | :--- | :--- |
| **`ECDH`** | NIST P-256 (`prime256v1`) | Uncompressed ham nokta: `0x04 \|\| X (32B) \|\| Y (32B)` = **65 bayt** |
| **`DH-2048`** | RFC 3526 MODP Group 14 (`g=2`, 2048-bit asal `p`) | **Sabit 256 bayt, işaretsiz (unsigned) big-endian**. Başta `0x00` işaret baytı varsa kırpılır, 256 bayttan kısaysa sol taraf `0x00` ile tamamlanır. |
| **`RSA-2048`** | RSA-2048 (`e=65537`), OAEP, ana hash **SHA-256**, MGF1 hash **SHA-256** | Sunucu açık anahtarı: **SPKI DER** (~294 bayt). İstemci şifreli sırrı (32B rastgele sır sarılır): **256 bayt**. |
| **`KYBER-768`** | **NIST FIPS 203 (ML-KEM-768)** (eski Round-3 değil) | Sunucu açık anahtarı: **1184 bayt**. İstemci kapsülü (ciphertext): **1088 bayt**. Paylaşılan sır: **32 bayt**. |

### 3.3. Anahtar Türetme (HKDF-SHA256 — RFC 5869)
Tüm yöntemlerden çıkan ham ortak sır (`sharedSecret`: 32 bayt veya DH-2048 için 256 bayt) aynı fonksiyonla **16 baytlık AES-128 anahtarına** dönüştürülür:

```text
IKM  = sharedSecret (ham baytlar)
Salt = clientNonce (32 B) || serverNonce (32 B)   // ham 64 bayt, string birleştirme değil
Info = UTF-8("kripto-v1:enc:<method>:<clientId>")  // buildHkdfInfo(method, clientId)
L    = 16 bayt (128 bit)
Key  = HKDF-SHA256(IKM, Salt, Info, 16)
```
`clientNonce` istemcinin, `serverNonce` sunucunun her el sıkışmasında ürettiği taze 32 baytlık değerlerdir (bkz. §4.2).

### 3.4. Simetrik Şifreleme (AES-128-GCM + AAD)
- **Algoritma:** AES-128-GCM (AEAD). Anahtar 16 bayt, nonce her şifrelemede CSPRNG ile üretilen **12 bayt**, kimlik doğrulama etiketi tam **16 bayt**tır; dolgu yoktur.
- **Wire biçimi:** `nonce` (12 B Base64) + `payload = Base64(ciphertext || 16 B tag)`. Ayrı `mac` alanı yoktur; şifreli metin düz metinle aynı uzunluktadır. `INSECURE` modda `nonce: null`, `seq: null` ve `payload` düz metindir.
- **Motor eşitliği:** `MANUAL` (saf TypeScript CTR + GHASH, sabit zamanlı etiket karşılaştırması) ve `LIBRARY` (Web Cryptography API `AES-GCM`, `tagLength: 128`) aynı anahtar/nonce/AAD/açık metin için bayt düzeyinde birebir aynı `payload` üretir.
- **Sıra sayacı (`seq`):** İstemci ve sunucu her oturum anahtarı için iki bağımsız monotonik sayaç tutar (`sendSeq`, `recvSeq`; yeni anahtar kurulunca ikisi de `0`). Alıcı gelen güvenli çerçevede `seq === recvSeq` kontrolünü yapar; sayaç yalnızca AEAD çözmesi başarılı olduktan sonra artar. Uyuşmazlık `DECRYPT_FAILED` döner. Gönderen taraf asenkron şifrelemeleri küçük bir kuyruktan geçirerek çerçevelerin `seq` sırasıyla hatta çıkmasını sağlar. Rastgele 96-bit nonce için pratik sınır anahtar başına ~2³² çerçevedir; oturum `rekey` ile yenilenir.
- **Kanonik AAD** (`@kripto/protocol`, boşluksuz JSON dizisi, UTF-8; tek kaynak):
  - Mesaj: `["kripto-aad-v1","message",1,"<messageId>","<roomId ?? ''>","<from>","SECURE",<seq>]`
  - Dosya dilimi: `["kripto-aad-v1","file.chunk",1,"<transferId>",<chunkIndex>,"<roomId ?? ''>",<seq>]`
  - `roomId` daima wire'daki ham alandan gelir (yoksa/`null` ise `""`); UI aktif oda varsayılanı AAD'ye girmez. `from` hop-by-hop yeniden şifrelemede ve geçmişte asıl gönderenin `clientId`'sidir. `messageId` şifrelemeden önce üretilip AAD'ye dahil edilir.

### 3.5. Sertifikalar, İmzalar ve Cihaz Kimliği
- **İmza biçimi:** ECDSA P-256 + SHA-256. Açık anahtar 65 bayt sıkıştırılmamış SEC1 (`0x04 || X || Y`) Base64; imza 64 bayt IEEE P1363 (`r || s`) Base64.
- **Sunucu sertifikası:** `Kripto Dev Root CA` tarafından imzalanır; istemci Root CA açık anahtarını pinler (`DEV_ROOT_CA_PUBLIC_KEY_BASE64`) ve sertifikayı yalnızca bu anahtarla doğrular (`issuer` string'ine bakarak başka anahtar kabul etmez). Kanonik imza baytları: `["kripto-cert-v1",1,"<subjectId>","<role>","<publicKeyBase64>",<issuedAt>,<expiresAt>,"<issuer>"]`.
- **El sıkışma transkripti:** Sunucu `["kripto-handshake-v1",1,"<method>","<clientId>","<clientNonce>","<serverNonce>","<serverPublicKeyBase64>","<clientPayloadBase64>","<serverCert.signatureBase64>"]` baytlarını sertifikasındaki anahtarla imzalar; istemci doğrulamadan anahtar kurmaz.
- **İstemci cihaz kimliği:** Her istemci tarayıcıda dışa aktarılamaz (`extractable: false`) bir ECDSA P-256 anahtarı üretir; özel `CryptoKey` IndexedDB'de saklanır (`localStorage`'a JWK yazılmaz). Açık anahtar `session.profile.publicKeyBase64` ile sunucuya kaydedilir, oturum içinde değiştirilemez. Site verisi temizlenirse yeni kimlik oluşur.
- **Dosya yazar imzası:** `file.end` içinde `senderPublicKeyBase64` + `authorSignatureBase64` zorunludur. Kanonik baytlar: `["kripto-file-v1",1,"<transferId>","<roomId ?? ''>","<from>","<fileName>","<mimeType>",<sizeBytes>,<totalChunks>,"<sha256>"]` (`sha256` küçük harf hex; sayılar sayı olarak). Sunucu imzayı oturum profil anahtarıyla fail-closed doğrular. İstemci gelen/geçmiş transferlerde `verified`/`invalid`/`missing` durumunu gösterir; eksik imzada indirme varsayılan olarak engellenir (`VITE_ALLOW_MISSING_FILE_SIGNATURE=1` / sunucuda `KRIPTO_ALLOW_MISSING_FILE_SIGNATURE=1` ile uyarıyla açılabilir). Parmak izi `SHA-256(65 B ham açık anahtar)` hex değeridir.

---

## 4. Mesaj Kataloğu

### 4.1. Bağlantı Bildirimi (`push`)
Sunucu bağlantıyı kabul ettiğinde istemciye ve diğer bağlı istemcilere güncel listeyi yollar:
```json
{
  "v": 1,
  "kind": "push",
  "type": "clients.list",
  "ts": 1733000000100,
  "data": {
    "clients": [
      { "clientId": "client-1", "name": "Ali", "secure": true, "method": "ECDH" },
      { "clientId": "client-2", "name": "Ayse", "secure": true, "method": "KYBER-768" }
    ]
  }
}
```

---

### 4.2. Anahtar Değişimi (El Sıkışma)

#### A) RSA-2048 ve KYBER-768 (2 Tur — Sunucu Açık Anahtar Gönderir)
1. İstemci taze 32 baytlık `clientNonce` üretip sunucunun açık anahtarını ister:
   - `req` → `type: "handshake.server-key"`
   - `data`: `{ "method": "RSA-2048", "clientNonce": "<base64-32B>" }` veya `{ "method": "KYBER-768", "clientNonce": "<base64-32B>" }`
2. Sunucu açık anahtarını, kendi 32 baytlık `serverNonce` değerini ve Root CA imzalı sertifikasını döner:
   - `res` → `data`: `{ "method": "KYBER-768", "serverPublicKey": "<base64>", "keyGenMs": 0.18, "serverNonce": "<base64-32B>", "serverCert": { "...": "CanonicalCertificate" } }`
3. İstemci sırrı kapsüller / RSA-OAEP ile şifreler ve **aynı** `clientNonce` ile gönderir:
   - `req` → `type: "handshake.complete"`
   - `data`: `{ "method": "KYBER-768", "clientPayload": "<base64>", "clientNonce": "<base64-32B>" }`
4. Sunucu paketi açar, §3.3'teki nonce bağlı HKDF ile 16 baytlık oturum anahtarını üretir, transkripti sertifika anahtarıyla imzalar ve döner:
   - `res` → `data`: `{ "method": "KYBER-768", "serverPayload": null, "exchangeMs": 0.31, "packetBytes": 2272, "serverNonce": "<base64-32B>", "serverCert": { "...": "aynı sertifika" }, "transcriptSignature": "<base64-64B>" }`

#### B) ECDH ve DH-2048 (1 Tur — Karşılıklı Açık Değer)
1. İstemci kendi anahtar çiftini üretip açık değerini ve taze 32 baytlık `clientNonce` gönderir:
   - `req` → `type: "handshake.complete"`
   - `data`: `{ "method": "ECDH", "clientPayload": "<base64-65B-veya-256B>", "clientNonce": "<base64-32B>" }`
2. Sunucu kendi anahtar çiftini üretir, ortak sırrı + nonce bağlı `HKDF-SHA256` anahtarını hesaplar ve kendi açık değerini, `serverNonce`, sertifika ve transkript imzasını döner:
   - `res` → `data`: `{ "method": "ECDH", "serverPayload": "<base64-65B-veya-256B>", "keyGenMs": 0.12, "exchangeMs": 0.25, "packetBytes": 130, "serverNonce": "<base64-32B>", "serverCert": { "...": "CanonicalCertificate" }, "transcriptSignature": "<base64-64B>" }`
3. İstemci doğrulama sırası: şema + 32 B nonce kontrolü → pinlenmiş Root CA ile sertifika doğrulaması (`INVALID_CERT`) → sertifika açık anahtarıyla transkript imzası doğrulaması (`INVALID_SIGNATURE`) → HKDF anahtar türetimi. Hata durumunda yeni anahtar kurulmaz, varsa eski anahtar silinir ve `sendSeq`/`recvSeq` sıfırlanır. İki turlu yöntemlerde `server-key` ve `complete` yanıtlarındaki `serverNonce`/`serverCert` birebir aynı olmalı, `complete` isteğindeki `clientNonce` ilk turdakiyle aynı olmalıdır. 12 baytlık GCM nonce'u ile 32 baytlık el sıkışma nonce'u karıştırılmaz.

---

### 4.3. Metin Mesajlaşma

#### Gönderme (`req` → `message.send`)
```json
{
  "v": 1,
  "kind": "req",
  "id": "r5",
  "type": "message.send",
  "ts": 1733000010000,
  "data": {
    "messageId": "m-101",
    "to": "client-2",
    "mode": "SECURE",
    "nonce": "<base64-12B>",
    "seq": 0,
    "payload": "<base64-ciphertext||16B-tag>"
  }
}
```
- `mode === "SECURE"` iken `nonce` (12 B Base64) ve `seq` (negatif olmayan tam sayı) zorunludur. `mode === "INSECURE"` iken `nonce: null`, `seq: null` ve `payload` doğrudan düz metin (`"Merhaba"`) olur.
- `to` boş/null bırakılırsa sunucu mesajı gönderen hariç diğer bağlı istemcilere iletir.

#### Sunucu Yanıtı / ACK (`res`)
```json
{
  "v": 1,
  "kind": "res",
  "re": "r5",
  "ok": true,
  "data": { "messageId": "m-101", "deliveredTo": ["client-2"] }
}
```

#### Alıcıya İletim (`push` → `chat.message`)
Sunucu `SECURE` modda mesajı gönderenin anahtarıyla çözer, konsola/loglara yazar, ardından her alıcı için **alıcının anahtarı + yeni rastgele nonce + sıradaki `seq`** ile yeniden şifreleyip gönderir (AAD'deki `from` asıl gönderici kalır):
```json
{
  "v": 1,
  "kind": "push",
  "type": "chat.message",
  "ts": 1733000010020,
  "data": {
    "messageId": "m-101",
    "from": "client-1",
    "fromName": "Ali",
    "mode": "SECURE",
    "nonce": "<base64-yeni-12B>",
    "seq": 7,
    "payload": "<base64-alici-anahtariyla-ciphertext||tag>"
  }
}
```

---

### 4.4. Parçalı PDF / Dosya Transferi (64 KB Dilimler)

- **Parça Boyutu:** `65536` bayt (64 KiB).

#### Yükleme (Gönderen → Sunucu)
1. **`file.start` (`req`):**
   ```json
   {
     "transferId": "f-201",
     "to": "client-2",
     "fileName": "rapor.pdf",
     "mimeType": "application/pdf",
     "sizeBytes": 180400,
     "totalChunks": 3,
     "sha256": "<dosyanin-hex-sha256-ozeti>",
     "mode": "SECURE"
   }
   ```
   Yanıt (`res`): `{ "accepted": true }`
2. **`file.chunk` (`req` — her parça için sırayla, ACK bekleyerek):**
   ```json
   {
     "transferId": "f-201",
     "chunkIndex": 0,
     "nonce": "<base64-12B-veya-null>",
     "seq": 0,
     "payload": "<base64-sifreli-CT||tag-veya-ham-parca>"
   }
   ```
   Yanıt (`res`): `{ "chunkIndex": 0, "received": true }`
3. **`file.end` (`req`):** (imza alanları zorunludur, bkz. §3.5)
   ```json
   { "transferId": "f-201", "senderPublicKeyBase64": "<base64-65B>", "authorSignatureBase64": "<base64-64B>" }
   ```
   Sunucu yazar imzasını oturum profil anahtarıyla fail-closed doğrular (uyuşmazsa geçici dosyayı siler, `INVALID_SIGNATURE` döner), birleştirilen dosyanın SHA-256 özetini doğrular, diske kaydeder, gönderene `{ "verified": true }` döner ve alıcıya **`file.available` (`push`)** yollar (imza alanları ve `from`/`mimeType`/`totalChunks` dahil):
   ```json
   {
     "transferId": "f-201",
     "from": "client-1",
     "fromName": "Ali",
     "fileName": "rapor.pdf",
     "sizeBytes": 180400,
     "sha256": "<hex>",
     "mode": "SECURE"
   }
   ```

#### İndirme (Alıcı → Sunucu)
1. Alıcı **`file.download` (`req`)** yollar: `{ "transferId": "f-201" }`.
2. Sunucu diskten dosyayı 64 KiB dilimler halinde okur; `SECURE` modda her dilimi **alıcının anahtarı + yeni nonce + sıradaki `seq`** ile şifreleyip sırayla:
   - `push` → `file.start`
   - `push` → `file.chunk` (0 .. N-1)
   - `push` → `file.end`
   gönderir ve `file.download` isteğine `res` (`{ "complete": true }`) döner.

---

## 5. Ortak Doğrulama Test Vektörleri

Tüm ekip üyeleri kendi HKDF ve Manuel/Hazır AES kodlarını aşağıdaki doğrulanmış değerlerle test etmelidir (`packages/crypto/src/test-vectors.ts` içinde tanımlıdır):

### Vektör 1 — HKDF-SHA256 (nonce bağlı salt)
- **IKM (hex, 32 B):** `000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f`
- **Salt:** `clientNonce` (32 B, tamamı `0x11`) `||` `serverNonce` (32 B, tamamı `0x22`) = 64 bayt ham değer
- **Info (UTF-8):** `kripto-v1:enc:ECDH:client-1`
- **Beklenen 16 B Anahtar (hex):** `1c567572dcec697ff57ce645d43e2333`
- **Beklenen 16 B Anahtar (Base64):** `HFZ1ctzsaX/1fOZF1D4jMw==`

### Vektör 2 — AES-128-GCM (NIST SP 800-38D, boş AAD)
- **Key (hex):** `00000000000000000000000000000000`
- **Nonce (hex, 12 B):** `000000000000000000000000`
- **AAD:** boş
- **Açık Metin:** boş
- **Beklenen CT:** `` (boş)
- **Beklenen Tag (hex):** `58e2fccefa7e3061367f1d57a4e7455a`

### Vektör 3 — AES-128-GCM (NIST SP 800-38D)
- **Key (hex):** `00000000000000000000000000000000`
- **Nonce (hex, 12 B):** `000000000000000000000000`
- **AAD:** boş
- **Açık Metin (hex, 16 B):** `00000000000000000000000000000000`
- **Beklenen CT (hex):** `0388dace60b6a392f328c2b971b2fe78`
- **Beklenen Tag (hex):** `ab6e47d42cec13bdf53a67b21257bddf`
- **Wire `payload`:** `Base64(CT || TAG)` taşınır.

> Eski CBC/PKCS#7/`iv`/`mac` biçimleri kaldırılmıştır; `MAC_MISMATCH` yalnızca rezerve hatadır ve GCM yolunda üretilmez. Profil açık anahtarı `clients.list` / `room.members` ve `chat.history` transferlerinde `publicKeyBase64` / imza alanlarıyla taşınır.
