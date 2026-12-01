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
- **İkili Veri Kodlaması:** Tüm anahtarlar, IV'ler, şifreli veriler ve dosya parçaları JSON içinde standart **Base64 (RFC 4648, `=` dolgulu)** olarak taşınır.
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
| `DECRYPT_FAILED` | AES çözme veya PKCS#7 padding doğrulaması başarısız |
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
Salt = UTF-8(clientId)
Info = UTF-8("secure-chat-v1:" + method)
L    = 16 bayt (128 bit)
Key  = HKDF-SHA256(IKM, Salt, Info, 16)
```

### 3.4. Simetrik Şifreleme (AES-128-CBC + PKCS#7)
- **Anahtar Uzunluğu:** 16 bayt (128 bit).
- **Blok Boyutu:** 16 bayt.
- **Mod:** CBC (Cipher Block Chaining).
- **Dolgulama (Padding):** PKCS#7 (veri 16 baytın tam katı olsa bile 16 adet `0x10` baytından oluşan ek blok eklenir).
- **IV:** Her mesaj ve her dosya parçası için kriptografik rastgele üreteçle taze **16 bayt** üretilir; zarfta `iv` alanında Base64 olarak açık gönderilir.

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
1. İstemci sunucunun açık anahtarını ister:
   - `req` → `type: "handshake.server-key"`
   - `data`: `{ "method": "RSA-2048" }` veya `{ "method": "KYBER-768" }`
2. Sunucu açık anahtarını döner:
   - `res` → `data`: `{ "method": "KYBER-768", "serverPublicKey": "<base64>", "keyGenMs": 0.18 }`
3. İstemci sırrı kapsüller / RSA-OAEP ile şifreler ve gönderir:
   - `req` → `type: "handshake.complete"`
   - `data`: `{ "method": "KYBER-768", "clientPayload": "<base64>" }`
4. Sunucu paketi açar, `HKDF-SHA256` ile 16 baytlık `session.key` üretip oturuma kaydeder ve yanıt döner:
   - `res` → `data`: `{ "method": "KYBER-768", "serverPayload": null, "exchangeMs": 0.31, "packetBytes": 2272 }`

#### B) ECDH ve DH-2048 (1 Tur — Karşılıklı Açık Değer)
1. İstemci kendi anahtar çiftini üretip açık değerini gönderir:
   - `req` → `type: "handshake.complete"`
   - `data`: `{ "method": "ECDH", "clientPayload": "<base64-65B-veya-256B>" }`
2. Sunucu kendi anahtar çiftini üretir, ortak sırrı + `HKDF-SHA256` anahtarını hesaplar ve kendi açık değerini döner:
   - `res` → `data`: `{ "method": "ECDH", "serverPayload": "<base64-65B-veya-256B>", "keyGenMs": 0.12, "exchangeMs": 0.25, "packetBytes": 130 }`
3. İstemci gelen `serverPayload` ile aynı ortak sırrı ve `HKDF-SHA256` anahtarını hesaplar.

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
    "iv": "<base64-16B>",
    "payload": "<base64-ciphertext>"
  }
}
```
- `mode === "INSECURE"` iken `iv: null`, `payload` doğrudan düz metin (`"Merhaba"`) olur.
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
Sunucu `SECURE` modda mesajı gönderenin anahtarıyla çözer, konsola/loglara yazar, ardından her alıcı için **alıcının anahtarı + yeni rastgele IV** ile yeniden şifreleyip gönderir:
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
    "iv": "<base64-yeni-16B>",
    "payload": "<base64-alici-anahtariyla-ciphertext>"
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
     "iv": "<base64-16B-veya-null>",
     "payload": "<base64-sifreli-veya-ham-parca>"
   }
   ```
   Yanıt (`res`): `{ "chunkIndex": 0, "received": true }`
3. **`file.end` (`req`):**
   ```json
   { "transferId": "f-201" }
   ```
   Sunucu birleştirilen dosyanın SHA-256 özetini doğrular, diske kaydeder, gönderene `{ "verified": true }` döner ve alıcıya **`file.available` (`push`)** yollar:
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
2. Sunucu diskten dosyayı 64 KiB dilimler halinde okur; `SECURE` modda her dilimi **alıcının anahtarı + yeni IV** ile şifreleyip sırayla:
   - `push` → `file.start`
   - `push` → `file.chunk` (0 .. N-1)
   - `push` → `file.end`
   gönderir ve `file.download` isteğine `res` (`{ "complete": true }`) döner.

---

## 5. Ortak Doğrulama Test Vektörleri

Tüm ekip üyeleri kendi HKDF ve Manuel/Hazır AES kodlarını aşağıdaki doğrulanmış değerlerle test etmelidir (`packages/crypto/src/test-vectors.ts` içinde tanımlıdır):

### Vektör 1 — HKDF-SHA256
- **IKM (hex, 32 B):** `000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f`
- **Salt (UTF-8):** `client-1`
- **Info (UTF-8):** `secure-chat-v1:ECDH`
- **Beklenen 16 B Anahtar (hex):** `02302f3a7aba80a0d2c164a0dccadd16`
- **Beklenen 16 B Anahtar (Base64):** `AjAvOnq6gKDSwWSg3MrdFg==`

### Vektör 2 — AES-128-CBC + PKCS#7 (Normal Padding — 13 Bayt Giriş)
- **Key (hex):** `02302f3a7aba80a0d2c164a0dccadd16`
- **IV (hex):** `00112233445566778899aabbccddeeff`
- **IV (Base64):** `ABEiM0RVZneImaq7zN3u/w==`
- **Açık Metin (UTF-8, 13 B):** `Merhaba Dunya`
- **Beklenen Şifreli Metin (hex, 16 B):** `0594329e575bd4e85eaf5d28de10767b`
- **Beklenen Şifreli Metin (Base64):** `BZQynldb1Oher10o3hB2ew==`

### Vektör 3 — AES-128-CBC + PKCS#7 (Tam 16 Bayt Giriş — Ek Blok Testi)
- **Key (hex):** `02302f3a7aba80a0d2c164a0dccadd16`
- **IV (hex):** `00112233445566778899aabbccddeeff`
- **Açık Metin (UTF-8, 16 B):** `0123456789abcdef`
- **Beklenen Şifreli Metin (hex, 32 B):** `c3d69ea7803b08db71331ba32a9caed06955a0a1391794ddcabe62fde207fd30`
- **Beklenen Şifreli Metin (Base64):** `w9aep4A7CNtxMxujKpyu0GlVoKE5F5Tdyr5i/eIH/TA=`
