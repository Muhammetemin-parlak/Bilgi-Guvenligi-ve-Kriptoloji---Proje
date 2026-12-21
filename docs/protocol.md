# İletişim ve Kriptografi Protokol Sözleşmesi (v1)

> Güncel implementasyonun özeti. Kaynak doğrulama: `packages/protocol/src` (zarf/şemalar, `ERROR_CODES`, AAD ve imza baytları) ve `@kripto/crypto`. Taşıma bilinçli olarak şifresiz `ws://` (TLS yok) kullanır.

## 1. Taşıma ve Zarf

- **WebSocket adresi:** `ws://<host>:<port>?clientId=<benzersiz-id>&name=<görünen-ad>` (`clientId` zorunlu; `name` yoksa `clientId` kullanılır).
- **Kodlama:** UTF-8 JSON metin çerçeveleri; tüm ikili değerler standart, dolgulu (`=`) Base64'tir. Base64, 12/32/64/65 baytlık alanlarda katı çözülür (geçersiz dolgu/artık bit reddedilir).
- **Çerçeve sınırı:** Varsayılan **256 KiB** (`KRIPTO_MAX_FRAME_BYTES` ile artırılabilir, üst sınır **1 MiB**).
- **Medya HTTP uçları (aynı port):** `POST /avatars` (en fazla 128 KiB) ve `POST /banners` (en fazla 512 KiB) ham raster görsel alır (PNG/JPEG/WebP/GIF sihirli bayt doğrulaması). Başarıda `201 {url, contentType, sizeBytes}`; `GET`/`HEAD /avatars/<hash>.<ext>` ve `/banners/...` dosyayı sunar. Hatalar `400`/`413` JSON `{error}` döner (protokol hata kodu değildir).
- **Zarflar:**
  - İstek (`req`): `{"v":1,"kind":"req","id":"r1","type":"<komut>","ts":1733000000000,"data":{}}`
  - Başarılı yanıt (`res`): `{"v":1,"kind":"res","re":"r1","ok":true,"data":{}}`
  - Hata yanıtı (`res`): `{"v":1,"kind":"res","re":"r1","ok":false,"error":{"code":"INVALID_PAYLOAD","message":"..."}}`
  - Sunucu bildirimi (`push`): `{"v":1,"kind":"push","type":"<olay>","ts":1733000000500,"data":{}}`

## 2. Hata Kodları (`error.code`)

Yalnızca aşağıdaki 14 kod geçerlidir (`packages/protocol/src/envelope.ts`):

| Kod | Anlamı |
| :--- | :--- |
| `BAD_FRAME` | Bozuk JSON, zarf/şema ihlali, çerçeve boyutu aşımı, eksik `clientId` bağlantısı veya beklenmeyen sunucu hatası. |
| `UNKNOWN_TYPE` | Tanımsız komut `type` değeri. |
| `INVALID_PAYLOAD` | `data` şema veya alan doğrulamasından geçmedi (Base64, nonce, seq, açık anahtar, medya URL'si, transfer üst verisi, el sıkışma kripto doğrulaması). |
| `HANDSHAKE_REQUIRED` | `SECURE` işlem için oturum anahtarı yok; 2 turlu yöntemde `handshake.server-key` atlanmış veya işlem sırasında anahtar değişmiş. |
| `MODE_MISMATCH` | Mesaj/dosya modu oturum, hedef veya oda politikasıyla uyuşmuyor (ör. `SECURE` odada `INSECURE` trafik, hedef aynı modda/hazır değil). |
| `DECRYPT_FAILED` | AES-GCM etiket/AAD doğrulaması başarısız, beklenmeyen/atlanmış `seq` veya aynı anahtarla nonce tekrarı. |
| `TARGET_NOT_FOUND` | Hedef istemci yok/kapalı/kendisi; indirilebilir dosya yok veya erişim yetkisi yok; akış sırasında hedef ayrıldı. |
| `FILE_HASH_MISMATCH` | Birleştirilen dosyanın SHA-256 özeti bildirilenle uyuşmuyor. |
| `ROOM_NOT_FOUND` | Oda yok veya süresi dolmuş. |
| `INVALID_JOIN_CODE` | Özel oda için yanlış/süresi dolmuş katılım kodu ya da kodla eşleşen aktif özel oda yok. |
| `FORBIDDEN` | Yetkisiz işlem: sahibi olmayan oda yönetimi, üye olmayan geçmiş erişimi, oturumda cihaz açık anahtarını değiştirme. |
| `BANNED` | İstemci o odadan yasaklanmış. |
| `INVALID_CERT` | Sunucu sertifikası pinlenmiş Root CA, rol, veren, yapı veya geçerlilik süresi açısından doğrulanamadı (istemci tarafı). |
| `INVALID_SIGNATURE` | El sıkışma transkript imzası veya dosya yazar imzası geçersiz; dosyanın `senderPublicKeyBase64` değeri oturumdaki kayıtlı anahtarla uyuşmuyor veya kayıtlı anahtar yok. |

## 3. Kriptografik Formatlar

### 3.1 Sabitler

- **Modlar (`mode`):** `"INSECURE"` | `"SECURE"`
- **Anahtar değişimi (`method`):** `"RSA-2048"` | `"DH-2048"` | `"ECDH"` | `"KYBER-768"`
- **AES motorları:** `"MANUAL"` | `"LIBRARY"` (ilk istekte taşınır; sunucu yapılandırılmış motoru kullanır)

### 3.2 Anahtar Değişimi Ağ Formatları

| Yöntem | Standart | Ağda taşınan ham veri (Base64 öncesi) |
| :--- | :--- | :--- |
| `ECDH` | NIST P-256 (`prime256v1`) | Sıkıştırılmamış nokta: `0x04 \|\| X (32B) \|\| Y (32B)` = **65 B** |
| `DH-2048` | RFC 3526 MODP Grup 14 | **256 B** işaretsiz big-endian (baş `0x00` kırpılır, eksikse sola sıfırla doldurulur) |
| `RSA-2048` | RSA-2048 OAEP SHA-256 / MGF1-SHA-256 | Sunucu açık anahtarı: SPKI DER (~294 B); istemci yükü (32 B sır sarılmış): **256 B** |
| `KYBER-768` | NIST FIPS 203 ML-KEM-768 | Sunucu açık anahtarı: **1184 B**; istemci kapsülü: **1088 B**; ortak sır: **32 B** |

### 3.3 Oturum Anahtarı — HKDF-SHA256

```text
IKM  = ham ortak sır (sharedSecret)
Salt = clientNonce (32 B) || serverNonce (32 B)      // 64 ham bayt
Info = UTF-8("kripto-v1:enc:<method>:<clientId>")
L    = 16                                            // 128-bit AES anahtarı
Key  = HKDF-SHA256(IKM, Salt, Info, 16)
```

### 3.4 AES-128-GCM, Sayaç ve AAD

- **Algoritma:** AES-128-GCM; anahtar 16 B, nonce her şifrelemede CSPRNG ile üretilen **12 B**, etiket **16 B**, dolgu yok.
- **Wire:** `SECURE` için `nonce` 12 B Base64, `seq` negatif olmayan güvenli tam sayı, `payload = Base64(ciphertext || 16B tag)`. `INSECURE` için `nonce: null`, `seq: null` (veya yok), `payload` düz metin / ham parça.
- **Sayaç:** Oturum anahtarı başına iki yönlü tek sayaç (`sendSeq`, `recvSeq`); mesajlar ve dosya dilimleri aynı sayacı paylaşır. Yeni anahtar kurulunca (handshake veya `session.set-mode`) ikisi de `0`'lanır. Alıcı `seq === recvSeq` bekler; yalnızca AEAD doğrulandıktan sonra ilerler. Aynı anahtarla nonce tekrarı da reddedilir → `DECRYPT_FAILED`.
- **Kanonik AAD (UTF-8, boşluksuz JSON dizisi):**
  - Mesaj: `["kripto-aad-v1","message",1,"<messageId>","<roomId ?? ''>","<from>","SECURE",<seq>]`
  - Dosya dilimi: `["kripto-aad-v1","file.chunk",1,"<transferId>",<chunkIndex>,"<roomId ?? ''>",<seq>]`
  - `roomId` daima ham wire alanıdır (`null`/yok → `""`); UI aktif oda varsayılanı kullanılmaz. `from` yeniden şifrelemede asıl gönderenin `clientId` sidir. `messageId` şifrelemeden önce üretilir.
- **Motor eşitliği:** `MANUAL` (saf TS CTR+GHASH) ve `LIBRARY` (WebCrypto AES-GCM) aynı girdide bayt bayt aynı çıktıyı verir.

### 3.5 İmzalar, Sertifika ve Cihaz Kimliği

- **Biçim:** ECDSA P-256 + SHA-256. Açık anahtar 65 B sıkıştırılmamış (`0x04||X||Y`) Base64; imza 64 B IEEE P1363 (`r||s`) Base64.
- **Sunucu sertifikası:** Pinlenmiş Root CA açık anahtarı (`DEV_ROOT_CA_PUBLIC_KEY_BASE64`) ve beklenen `issuer` (`Kripto Dev Root CA`) ile doğrulanır; yalnızca `role: "server"`. Doğrulama sırası: biçim → veren → rol → açık anahtar → imza → geçerlilik. Hata `INVALID_CERT`. Kanonik imza baytları:
  `["kripto-cert-v1",1,"<subjectId>","<role>","<publicKeyBase64>",<issuedAt>,<expiresAt>,"<issuer>"]`
- **El sıkışma transkripti:** Sunucu sertifikasındaki anahtarla imzalar; istemci anahtar türetmeden önce doğrular (`INVALID_SIGNATURE`). Kanonik baytlar:
  `["kripto-handshake-v1",1,"<method>","<clientId>","<clientNonce>","<serverNonce>","<serverPublicKeyBase64>","<clientPayloadBase64>","<serverCert.signatureBase64>"]`
- **İstemci cihaz kimliği:** Tarayıcıda `extractable: false` ECDSA P-256 anahtarı (IndexedDB'de `CryptoKey`; `localStorage`'a JWK yazılmaz). Açık anahtar `session.profile.publicKeyBase64` ile kaydedilir, aynı oturumda değiştirilemez (`FORBIDDEN`). Parmak izi `SHA-256(65 B ham açık anahtar)` hex.
- **Dosya yazar imzası:** `file.end` içinde `senderPublicKeyBase64` + `authorSignatureBase64` zorunludur. Sunucu oturumdaki kayıtlı anahtarla fail-closed doğrular; uyuşmazlık/eksiklik geçici dosyayı siler ve `INVALID_SIGNATURE` döner. İstemci gelen transferlerde ve geçmişte doğrular; varsayılan olarak eksik/geçersiz imzada indirmeyi engeller (`VITE_ALLOW_MISSING_FILE_SIGNATURE=1` yalnız *eksik* imzada uyarıyla izin verir). Kanonik baytlar (`sha256` küçük harf hex):
  `["kripto-file-v1",1,"<transferId>","<roomId ?? ''>","<from>","<fileName>","<mimeType>",<sizeBytes>,<totalChunks>,"<sha256>"]`

## 4. Protokol Komutları (`req` → `res`)

### 4.1 Oturum ve El Sıkışma

| `type` | İstek `data` | Başarılı `res.data` |
| :--- | :--- | :--- |
| `session.set-mode` | `{mode}` | `{mode}` |
| `session.profile` | `{displayName?, avatarUrl?, publicKeyBase64?}` | `{displayName, avatarUrl, publicKeyBase64?}` |
| `handshake.server-key` | `{method:"RSA-2048"\|"KYBER-768", clientNonce}` (32 B Base64) | `{method, serverPublicKey, keyGenMs, serverNonce, serverCert}` |
| `handshake.complete` | `{method, clientPayload, clientNonce}` (32 B Base64) | `{method, serverPayload: string\|null, keyGenMs, exchangeMs, packetBytes, serverNonce, serverCert, transcriptSignature}` |

- `session.set-mode` mevcut anahtarı, sayaçları ve bekleyen el sıkışma durumunu temizler; `SECURE` seçimi tek başına anahtar kurmaz. Güvenlik durumu değişirse `clients.list` ve ilgili `room.members` push'ları gider.
- 2 turlu yöntemler (`RSA-2048`, `KYBER-768`): `handshake.server-key` → aynı `clientNonce` ile `handshake.complete`; önceki tur yoksa/farklıysa `HANDSHAKE_REQUIRED`, nonce uyuşmazsa `INVALID_PAYLOAD`. 1 turlu yöntemler (`ECDH`, `DH-2048`): yalnız `handshake.complete`; `serverPayload` sunucunun açık değeridir.
- Başarılı `handshake.complete` oturumu `SECURE` yapar, yeni 16 B anahtarı kurar ve `sendSeq`/`recvSeq` sayacını sıfırlar.
- `session.profile`: açık anahtar geçerli 65 B P-256 olmalıdır; oturumda bir kez kaydedilir, değiştirilemez (`FORBIDDEN`). `displayName` 1–80 karakter (trim uygulanır); `avatarUrl` boşsa temizler, `data:` URL'si doğrulanıp medya deposuna alınır. Değişiklik `clients.list` ve üye olunan odaların `room.members` push'uyla yayılır.

### 4.2 Odalar ve Geçmiş

| `type` | İstek `data` | Başarılı `res.data` |
| :--- | :--- | :--- |
| `room.list` | `{}` | `{rooms: RoomSummary[]}` |
| `room.preview` | `{roomId, joinCode?}` | `RoomPreviewResult` |
| `room.create` | `{id?, name, description?, visibility, mode, banner?, bannerImageUrl?, ttlMs?}` | `{room}` |
| `room.update` | `{roomId, name?, description?, visibility?, mode?, banner?, bannerImageUrl?\|null, ttlMs?}` | `{room}` |
| `room.join` | `{roomId? , joinCode?}` | `{roomId, room, members}` |
| `room.leave` | `{roomId}` | `{ok:true}` |
| `room.destroy` | `{roomId, reason?\|null}` | `{ok:true}` |
| `room.code.create` | `{roomId, ttlMs?\|null}` | `{joinCode}` |
| `room.code.revoke` | `{roomId, codeId}` | `{ok:true}` |
| `room.kick` | `{roomId, clientId}` | `{ok:true}` |
| `room.ban` | `{roomId, clientId}` | `{ok:true}` |
| `chat.history` | `{roomId, limit?, beforeTimestamp?\|null, beforeId?\|null}` | `{messages, hasMore, transfers}` |

- Bir istemci aynı anda en fazla bir odada üyedir; `room.create`/`room.join` önceki odadan çıkarır. Görünürlük `public`/`private`; özel odalar başlangıçta süresiz bir 6 haneli katılım kodu alır (`room.update` ile `private` yapılınca da). `room.update`, `room.destroy`, kod oluşturma/iptal, `kick`, `ban` yalnızca oda sahibine açıktır (`FORBIDDEN`); sahip `kick`/`ban` hedefi olursa `INVALID_PAYLOAD` döner. Yasaklı istemci `BANNED` alır; yanlış/süresi dolmuş özel oda kodu `INVALID_JOIN_CODE` döner. `room.code.revoke` `"initial"` kodunu iptal etmez.
- `room.preview` oda yoksa hata değil `exists:false` döner; özel odada Üye/sahip veya geçerli kod yoksa oda özeti verilmez. Özetler izleyiciye göre kırpılır (özel odanın kodları yalnız sahip/üyeye görünür).
- Şemalar (`RoomSummary`, `RoomMember`, `RoomJoinCode`, `RoomPreviewResult`): `packages/protocol/src/domains/room.ts`. Üyelik/oda değişiklikleri `room.updated`, `room.members`, `room.destroyed` push'larıyla duyurulur.
- `chat.history`: yalnızca üye ve yasaklı olmayan istemci; `limit` varsayılan 30, en fazla 200. Geçmişte en az bir `SECURE` mesaj varsa istek sahibinin geçerli oturum anahtarı zorunludur (`HANDSHAKE_REQUIRED`); bu mesajlar istek sahibinin anahtarıyla, taze nonce ve sıradaki `seq` ile yeniden şifrelenip döner. `transfers` o sayfaya düşen dosya üst verileridir.

### 4.3 Metin Mesajları

| `type` | İstek `data` | Başarılı `res.data` |
| :--- | :--- | :--- |
| `message.send` | `{messageId, roomId?, to?, mode, aesEngine?, nonce, seq?, payload}` | `{messageId, deliveredTo}` |
| `message.ack` | `{messageId, to}` | `{messageId}` |

- **Oda mesajı (`roomId` dolu):** Üyelik/yasak kontrolü yapılır; `SECURE` odada `INSECURE` istek `MODE_MISMATCH`; `SECURE` istekte gönderenin anahtarı zorunlu (`HANDSHAKE_REQUIRED`), yalnız anahtarı hazır açık üyelere iletilir; `INSECURE` istek açık üyelere düz gider. `to` yok sayılır. Mesaj oda geçmişine eklenir (en fazla 500).
- **Doğrudan mesaj (`roomId` yok):** `mode`, gönderenin oturum moduyla aynı olmalı (`MODE_MISMATCH`). `SECURE` ise gönderenin anahtarı gerekir. `to` doluysa hedef açık, başka bir istemci ve aynı modda hazır olmalı; değilse `TARGET_NOT_FOUND`/`MODE_MISMATCH`. `to` yok/`null` ise diğer açık, aynı modda hazır istemcilere yayılır. Uygun alıcı yoksa `TARGET_NOT_FOUND`/`MODE_MISMATCH`.
- **Uçtan uca akış:** Sunucu `SECURE` çerçeveyi gönderenin anahtarı + AAD ile açar; her alıcı için alıcının anahtarı, taze 12 B nonce, alıcının sıradaki `seq`'i ve asıl `from`/`roomId` ile AAD'yi koruyarak yeniden şifreler. `messageId` korunur.
- `message.ack`: `to` (asıl gönderen) zorunludur; eksikse `INVALID_PAYLOAD`. İstek `to` istemciye `message.ack` push'u (`{messageId, from}`) yollar.

### 4.4 Dosya Aktarımı

| `type` | İstek `data` | Başarılı `res.data` |
| :--- | :--- | :--- |
| `file.start` | `{transferId, roomId?, to?, fileName, mimeType, description?, sizeBytes, totalChunks, sha256, mode, aesEngine?}` | `{accepted:true}` |
| `file.chunk` | `{transferId, roomId?, chunkIndex, nonce, seq?, payload}` | `{chunkIndex, received:true}` |
| `file.end` | `{transferId, roomId?, senderPublicKeyBase64, authorSignatureBase64}` | `{verified:true}` |
| `file.download` | `{transferId, roomId?}` | `{complete:true}` |
| `file.cancel` | `{transferId, roomId?}` | `{cancelled:true}` |

- **Yükleme:** `file.start` transferi ve geçici dosyayı başlatır; `totalChunks = ceil(sizeBytes / 65536)`, `transferId` aktif/tamamlanmış transferler arasında benzersiz olmalı. `file.chunk` dilimleri `chunkIndex = 0..N-1` sırasıyla ve her biri ACK beklenerek gönderilir; her düz dilim 1..65536 B. `SECURE` dilimde `nonce` 12 B, `seq` gönderenin sıradaki sayacı, `payload` `Base64(CT||tag)` ve AAD dosya dilimi AAD'sidir; `INSECURE` dilimde nonce/seq null, `payload` ham dilimin Base64'üdür. Oda transferlerinde üyelik/yasak/oda mod politikası uygulanır (`SECURE` odada `INSECURE` → `MODE_MISMATCH`); doğrudan transferde oturum modu ve alıcı hazırlığı doğrulanır.
- **Tamamlama:** `file.end` öncesi tüm dilim/baytlar gelmiş olmalı; oturumda kayıtlı açık anahtar mevcutsa `senderPublicKeyBase64` onunla aynı olmalı ve `authorSignatureBase64` geçerli olmalıdır. Aksi halde geçici dosya silinir → `INVALID_SIGNATURE`. Sunucu birleştirdiği dosyanın SHA-256'sını bildirilen özetle karşılaştırır; uyuşmazsa siler → `FILE_HASH_MISMATCH`. Başarıda dosya kaydedilir, oda geçmişine transfer eklenir ve uygun alıcılara `file.available` push'u gider; gönderene `{verified:true}` döner.
- **İndirme:** Erişim: oda transferinde yasaklı olmayan üye; doğrudan transferde gönderen dışındaki hedef (veya `to` boşsa uygun istemci). Yetkisiz/yoksa `TARGET_NOT_FOUND`. Sunucu sırayla `file.start`, `file.chunk` (0..N-1) ve `file.end` push'larıyla akıtır; `SECURE` dilimler alıcının anahtarı, taze nonce, alıcının sıradaki `seq`'i ve dosya AAD'siyle şifrelenir. Doğrudan indirmede mod uyuşmazlığı `MODE_MISMATCH`; akış sırasında hedef kapanırsa `TARGET_NOT_FOUND`. İstemci yazar imzasını ve indirilen dosyanın SHA-256'sını doğrular; geçersizse indirmeyi iptal eder.
- `file.cancel` gönderenin aktif transferini kesip geçici dosyayı siler; sahiplik yoksa/aktif değilse de `{cancelled:true}` döner.

## 5. Push Olayları

| `type` | `data` |
| :--- | :--- |
| `clients.list` | `{clients: ClientSummary[]}` — `{clientId, name, avatarUrl?, secure, method\|null, publicKeyBase64?}`; bağlantı/kesinti/profil değişiminde yayılır. |
| `chat.message` | `{messageId, roomId?, from, fromName, mode, aesEngine?, nonce, seq, payload, timestamp?}` — alıcıya göre yeniden şifrelenmiş mesaj. |
| `message.ack` | `{messageId, from}` |
| `room.updated` | `{room: RoomSummary}` — izleyiciye göre kırpılmış güncel oda özeti. |
| `room.destroyed` | `{roomId, reason?}` |
| `room.members` | `{roomId, members: RoomMember[]}` |
| `file.available` | `{transferId, roomId?, from, fromName, fileName, mimeType, description?, sizeBytes, totalChunks, sha256, mode, aesEngine?, senderPublicKeyBase64?, authorSignatureBase64?, timestamp?}` |
| `file.start` | İndirme akışı başlığı: `{transferId, to, roomId?, from?, fromName?, fileName, mimeType, description?, sizeBytes, totalChunks, sha256, mode, aesEngine?, senderPublicKeyBase64?, authorSignatureBase64?}` |
| `file.chunk` | İndirme dilimi: `{transferId, roomId?, chunkIndex, nonce, seq, payload}` |
| `file.end` | İndirme bitişi: `{transferId, roomId?, sha256, senderPublicKeyBase64?, authorSignatureBase64?}` |

## 6. Varsayılan Sınırlar

| Sınır | Değer |
| :--- | :--- |
| WebSocket çerçevesi | Varsayılan 256 KiB; `KRIPTO_MAX_FRAME_BYTES` ile en fazla 1 MiB |
| Dosya dilimi / dosya | 64 KiB dilim; varsayılan en fazla 25 MiB ve 512 dilim; tamamlanan dosya TTL 1 saat |
| Medya | Avatar 128 KiB, afiş 512 KiB; yalnız PNG/JPEG/WebP/GIF |
| Oda / katılım kodu | Varsayılan oda TTL 30 dk, `room.code.create` TTL 15 dk; `null` süresiz |
| Oda geçmişi | En fazla 500 mesaj, 100 transfer; sayfa başına varsayılan 30, en fazla 200 |

## 7. Ortak Test Vektörleri

Tam liste `packages/crypto/src/test-vectors.ts` içindedir:

- **Vektör 1 — HKDF-SHA256:** IKM = `000102...1f` (32 B), Salt = `0x11` × 32 B `||` `0x22` × 32 B, Info = `kripto-v1:enc:ECDH:client-1`, L=16 → anahtar hex `1c567572dcec697ff57ce645d43e2333` (Base64 `HFZ1ctzsaX/1fOZF1D4jMw==`).
- **Vektör 2 — AES-128-GCM (boş AAD, boş düz metin):** Key = 16×`00`, Nonce = 12×`00` → CT boş, Tag = `58e2fccefa7e3061367f1d57a4e7455a`.
- **Vektör 3 — AES-128-GCM (boş AAD):** Key = 16×`00`, Nonce = 12×`00`, düz metin = 16×`00` → CT = `0388dace60b6a392f328c2b971b2fe78`, Tag = `ab6e47d42cec13bdf53a67b21257bddf`; wire `payload = Base64(CT || TAG)`.
