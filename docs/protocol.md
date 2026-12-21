# İletişim ve Şifreleme Protokolü Özeti (v1)

> Bu belge, uygulamanın şu anki çalışma şeklini ve haberleşme kurallarını özetler. Teknik doğrulamalar `packages/protocol/src` ve `@kripto/crypto` paketlerinden alınmıştır. Sistemin taşıma katmanı, şifrelemeyi kendi içinde uyguladığını göstermek amacıyla bilinçli olarak şifresiz **WebSocket (`ws://`)** kullanır (yani TLS yoktur).

---

## 1. Bağlantı ve Mesaj Yapısı

* **Nasıl bağlanılır?** İstemciler `ws://<host>:<port>?clientId=<benzersiz-id>&name=<görünen-ad>` adresine bağlanır. `clientId` zorunludur; eğer `name` gönderilmezse `clientId` görünen ad olarak kullanılır.
* **Veri formatı:** Tüm iletişim UTF-8 kodlu JSON metinleriyle yapılır. Şifreli veriler veya anahtarlar gibi ikili (binary) veriler, standart Base64 formatında gönderilir. 12, 32, 64 ve 65 baytlık kritik alanlarda Base64 formatı sıkı bir şekilde kontrol edilir; eksik dolgu (`=`) veya hatalı karakter içeren mesajlar reddedilir.
* **Mesaj boyutu sınırı:** Tek bir mesaj (çerçeve) varsayılan olarak en fazla **256 KiB** olabilir. `KRIPTO_MAX_FRAME_BYTES` ayarıyla bu sınır **1 MiB**'a kadar artırılabilir.
* **Profil resmi ve afiş yükleme (HTTP):** WebSocket ile aynı port üzerinden çalışan iki basit HTTP adresi vardır:
* `POST /avatars` (maksimum **128 KiB**)
* `POST /banners` (maksimum **512 KiB**)
* Yalnızca gerçek PNG, JPEG, WebP veya GIF dosyaları kabul edilir (dosya içeriğinin başındaki sihirli baytlar kontrol edilir). Başarılı olursa `201 {url, contentType, sizeBytes}` döner. Yüklenen görseller `GET`/`HEAD` ile `/avatars/<hash>.<ext>` veya `/banners/...` adreslerinden görüntülenebilir. Hata durumunda `400` veya `413` ile `{error}` döner (bu hatalar protokol hata kodlarından bağımsızdır).



### Temel Mesaj (Zarf) Tipleri

Sistemde 4 çeşit JSON zarfı dolaşır:

* **İstek (`req`):** İstemcinin sunucudan bir şey talep etmesi.
`{"v":1,"kind":"req","id":"r1","type":"<komut>","ts":1733000000000,"data":{}}`
* **Başarılı Yanıt (`res`):** Sunucunun isteği onaylaması.
`{"v":1,"kind":"res","re":"r1","ok":true,"data":{}}`
* **Hatalı Yanıt (`res`):** Sunucunun isteği reddetmesi.
`{"v":1,"kind":"res","re":"r1","ok":false,"error":{"code":"INVALID_PAYLOAD","message":"..."}}`
* **Bildirim (`push`):** Sunucunun bir olay olduğunda istemcilere kendiliğinden haber vermesi.
`{"v":1,"kind":"push","type":"<olay>","ts":1733000000500,"data":{}}`

---

## 2. Hata Kodları (`error.code`)

Sunucunun döndürebileceği **14 standart hata kodu** vardır (`packages/protocol/src/envelope.ts`):

| Hata Kodu | Ne Anlama Gelir? |
| --- | --- |
| `BAD_FRAME` | Mesaj bozuk JSON içeriyor, boyut sınırını aşıyor, şema kurallarına uymuyor, bağlantıda `clientId` eksik veya beklenmeyen bir sunucu hatası oluştu. |
| `UNKNOWN_TYPE` | Sunucunun tanımadığı bir komut adı gönderildi. |
| `INVALID_PAYLOAD` | Komutun içindeki veriler (`data`) hatalı (bozuk Base64, geçersiz anahtar, yanlış URL, bozuk el sıkışma doğrulaması vb.). |
| `HANDSHAKE_REQUIRED` | Şifreli (`SECURE`) işlem yapmak için henüz ortak anahtar kurulmadı, iki adımlı anahtar değişiminde ilk adım atlandı veya işlem sırasında anahtar değişti. |
| `MODE_MISMATCH` | Güvenlik modu uyuşmuyor. Örneğin şifreli bir odaya şifresiz mesaj atılmaya çalışılıyor veya karşı taraf farklı bir modda. |
| `DECRYPT_FAILED` | Şifreli mesajın doğruluğu onaylanamadı (AES-GCM etiket/AAD hatası), mesaj sırası (`seq`) şaştı veya aynı `nonce` tekrar kullanıldı. |
| `TARGET_NOT_FOUND` | Hedef kullanıcı çevrimdışı/yok (veya kendiniz), dosya bulunamadı, erişim izniniz yok ya da dosya indirilirken karşı taraf bağlantıyı kesti. |
| `FILE_HASH_MISMATCH` | Yüklenen veya indirilen dosyanın parçaları birleştirildiğinde çıkan SHA-256 özeti, başta bildirilenle uyuşmuyor. |
| `ROOM_NOT_FOUND` | Aranan oda yok veya süresi dolup kapanmış. |
| `INVALID_JOIN_CODE` | Özel oda için girilen katılım kodu yanlış, süresi dolmuş veya böyle bir oda yok. |
| `FORBIDDEN` | Bu işlemi yapmaya yetkiniz yok (ör. oda sahibi değilsiniz, üye olmadığınız odanın geçmişini istiyorsunuz veya aynı oturumda cihaz açık anahtarınızı değiştirmeye çalışıyorsunuz). |
| `BANNED` | Bu odadan yasaklandınız. |
| `INVALID_CERT` | İstemci, sunucunun sertifikasını doğrulayamadı (kök sertifika, rol, veren kurum veya geçerlilik süresi hatalı). |
| `INVALID_SIGNATURE` | El sıkışma veya dosya yazar imzası geçersiz ya da dosyayı gönderenin açık anahtarı oturumdaki kayıtlı anahtarla eşleşmiyor. |

---

## 3. Şifreleme Nasıl Çalışıyor?

### 3.1 Temel Seçenekler

* **Modlar (`mode`):** `"INSECURE"` (şifresiz) veya `"SECURE"` (uçtan uca/sunucu aracılı şifreli).
* **Anahtar Değişim Yöntemleri (`method`):** `"RSA-2048"`, `"DH-2048"`, `"ECDH"`, `"KYBER-768"`.
* **AES Motorları:** `"MANUAL"` (saf TypeScript ile yazılmış CTR+GHASH) veya `"LIBRARY"` (tarayıcının/Node'un hazır WebCrypto kütüphanesi). Her iki motor da aynı girdiye **birebir aynı** çıktıyı verir.

### 3.2 Anahtar Değişimi Veri Boyutları

| Yöntem | Standart | Ağda Gönderilen Ham Veri (Base64 Öncesi) |
| --- | --- | --- |
| `ECDH` | NIST P-256 (`prime256v1`) | Sıkıştırılmamış nokta (`0x04 || X || Y`): **65 bayt** |
| `DH-2048` | RFC 3526 MODP Grup 14 | **256 bayt** işaretsiz sayı (baştaki sıfırlar temizlenir, eksikse sola sıfır eklenir) |
| `RSA-2048` | OAEP SHA-256 / MGF1-SHA-256 | Sunucu açık anahtarı: SPKI DER (~294 bayt); İstemcinin gönderdiği şifreli sır: **256 bayt** |
| `KYBER-768` | NIST FIPS 203 ML-KEM-768 | Sunucu açık anahtarı: **1184 bayt**; İstemci kapsülü: **1088 bayt**; Ortak sır: **32 bayt** |

### 3.3 Oturum Anahtarı Türetme (HKDF-SHA256)

Anahtar değişiminden elde edilen ham ortak sırdan, 128-bitlik (16 bayt) AES oturum anahtarı şu formülle türetilir:

```text
IKM  = Ham ortak sır (sharedSecret)
Salt = clientNonce (32 bayt) || serverNonce (32 bayt)   // Toplam 64 bayt
Info = UTF-8("kripto-v1:enc:<method>:<clientId>")
L    = 16                                               // 128-bit AES anahtarı
Key  = HKDF-SHA256(IKM, Salt, Info, 16)

```

### 3.4 AES-128-GCM, Sıra Numarası (Sayaç) ve AAD

* **Şifreleme:** 16 baytlık anahtar, her mesajda rastgele üretilen **12 baytlık `nonce`** ve **16 baytlık doğrulama etiketi (tag)** kullanılır.
* **Mesaj görünümü:** `SECURE` modda `payload` alanı `Base64(şifreli veri || 16 baytlık tag)` şeklindedir. `INSECURE` modda `nonce` ve `seq` boştur (`null`), `payload` düz metindir.
* **Sıra takibi (Replay koruması):** Her oturum anahtarı için gönderilen (`sendSeq`) ve alınan (`recvSeq`) tek bir sayaç tutulur. Hem sohbet mesajları hem dosya parçaları bu sayacı ortak kullanır. Yeni anahtar kurulduğunda sayaç `0`'dan başlar. Alıcı her zaman tam olarak beklediği sıra numarasını (`seq === recvSeq`) görmek ister ve aynı `nonce` değerinin tekrar kullanılmasını reddeder (`DECRYPT_FAILED`).
* **Ek Doğrulama Verisi (AAD):** Mesajların değiştirilmediğini ve doğru bağlamda olduğunu kanıtlamak için şu boşluksuz JSON dizisi AAD olarak kullanılır:
* **Mesaj için:** `["kripto-aad-v1","message",1,"<messageId>","<roomId ?? ''>","<from>","SECURE",<seq>]`
* **Dosya parçası için:** `["kripto-aad-v1","file.chunk",1,"<transferId>",<chunkIndex>,"<roomId ?? ''>",<seq>]`
* *Not:* `roomId` her zaman ham ağ verisidir (yoksa boş metin `""` olur). `from`, sunucu mesajı yeniden şifrelese bile asıl gönderenin kimliğidir.



### 3.5 İmzalar, Sertifikalar ve Cihaz Kimliği

Tüm imzalar **ECDSA P-256 + SHA-256** standardını kullanır (açık anahtar 65 bayt, imza 64 bayt).

1. **Sunucu Sertifikası:** İstemci, sunucunun kimliğini uygulamaya gömülü kök sertifika (`DEV_ROOT_CA_PUBLIC_KEY_BASE64`) ile doğrular. Veren kurum `Kripto Dev Root CA` ve rol `"server"` olmalıdır. Herhangi bir sorun çıkarsa `INVALID_CERT` hatası verilir.
* İmzalanan veri: `["kripto-cert-v1",1,"<subjectId>","<role>","<publicKeyBase64>",<issuedAt>,<expiresAt>,"<issuer>"]`


2. **El Sıkışma (Handshake) İmzası:** Sunucu, anahtar değişimi özetini sertifikasındaki anahtarla imzalar. İstemci, oturum anahtarını üretmeden önce bu imzayı kontrol eder (`INVALID_SIGNATURE`).
* İmzalanan veri: `["kripto-handshake-v1",1,"<method>","<clientId>","<clientNonce>","<serverNonce>","<serverPublicKeyBase64>","<clientPayloadBase64>","<serverCert.signatureBase64>"]`


3. **İstemci Cihaz Kimliği:** Tarayıcıda dışarı aktarılamayan (`extractable: false`) bir ECDSA P-256 anahtarı oluşturulur ve güvenli olarak IndexedDB'de saklanır. Bu anahtar `session.profile` ile sunucuya bildirilir ve oturum boyunca değiştirilemez (`FORBIDDEN`). Cihaz parmak izi, açık anahtarın SHA-256 özetidir.
4. **Dosya Yazar İmzası:** Bir dosya gönderimi biterken (`file.end`), gönderen kişi dosyanın özetini kendi cihaz anahtarıyla imzalamak zorundadır. Sunucu bu imzayı kontrol eder; eksik veya hatalıysa geçici dosyayı siler ve `INVALID_SIGNATURE` döndürür. İstemci tarafı da indirilen dosyalarda bu imzayı doğrular (yalnızca `VITE_ALLOW_MISSING_FILE_SIGNATURE=1` ayarı varsa *eksik* imzaya uyarı vererek izin verir).
* İmzalanan veri: `["kripto-file-v1",1,"<transferId>","<roomId ?? ''>","<from>","<fileName>","<mimeType>",<sizeBytes>,<totalChunks>,"<sha256>"]`



---

## 4. İstemci Komutları (`req` → `res`)

### 4.1 Oturum ve El Sıkışma

| Komut (`type`) | Gönderilen Veri (`data`) | Dönen Başarılı Veri (`res.data`) |
| --- | --- | --- |
| `session.set-mode` | `{mode}` | `{mode}` |
| `session.profile` | `{displayName?, avatarUrl?, publicKeyBase64?}` | `{displayName, avatarUrl, publicKeyBase64?}` |
| `handshake.server-key` | `{method: "RSA-2048"|"KYBER-768", clientNonce}` | `{method, serverPublicKey, keyGenMs, serverNonce, serverCert}` |
| `handshake.complete` | `{method, clientPayload, clientNonce}` | `{method, serverPayload, keyGenMs, exchangeMs, packetBytes, serverNonce, serverCert, transcriptSignature}` |

* **Mod Değişikliği:** `session.set-mode` mevcut anahtarı ve sayaçları sıfırlar; `SECURE` seçmek tek başına şifreleme başlatmaz, ardından el sıkışma gerekir.
* **Tek ve İki Turlu El Sıkışma:** `RSA-2048` ve `KYBER-768` iki adımda çalışır (önce `handshake.server-key`, sonra aynı `clientNonce` ile `handshake.complete`). `ECDH` ve `DH-2048` ise tek adımda (`handshake.complete`) tamamlanır. El sıkışma bittiğinde oturum `SECURE` olur ve sayaçlar sıfırlanır.
* **Profil Güncelleme:** Görünen ad 1–80 karakter olabilir. `avatarUrl` boş bırakılırsa resim temizlenir; `data:` formatında görsel gönderilirse doğrulanıp medya deposuna kaydedilir.

### 4.2 Odalar ve Sohbet Geçmişi

| Komut (`type`) | Gönderilen Veri (`data`) | Dönen Başarılı Veri (`res.data`) |
| --- | --- | --- |
| `room.list` | `{}` | `{rooms: RoomSummary[]}` |
| `room.preview` | `{roomId, joinCode?}` | `RoomPreviewResult` |
| `room.create` | `{id?, name, description?, visibility, mode, banner?, bannerImageUrl?, ttlMs?}` | `{room}` |
| `room.update` | `{roomId, name?, description?, visibility?, mode?, banner?, bannerImageUrl?|null, ttlMs?}` | `{room}` |
| `room.join` | `{roomId?, joinCode?}` | `{roomId, room, members}` |
| `room.leave` | `{roomId}` | `{ok:true}` |
| `room.destroy` | `{roomId, reason?|null}` | `{ok:true}` |
| `room.code.create` | `{roomId, ttlMs?|null}` | `{joinCode}` |
| `room.code.revoke` | `{roomId, codeId}` | `{ok:true}` |
| `room.kick` | `{roomId, clientId}` | `{ok:true}` |
| `room.ban` | `{roomId, clientId}` | `{ok:true}` |
| `chat.history` | `{roomId, limit?, beforeTimestamp?|null, beforeId?|null}` | `{messages, hasMore, transfers}` |

* **Oda Kuralları:** Her kullanıcı aynı anda en fazla **bir odada** bulunabilir. Yeni bir odaya girdiğinde veya oluşturduğunda eskisinden otomatik çıkar. Özel (`private`) odalar oluşturulduğunda süresiz bir 6 haneli katılım kodu alır (`"initial"` kodu iptal edilemez).
* **Yetkiler:** Oda düzenleme, kapatma, kod üretme/iptal etme ve kullanıcı atma/yasaklama yetkisi yalnızca oda sahibindedir (`FORBIDDEN`).
* **Geçmiş Mesajlar (`chat.history`):** Sadece odanın yasaklı olmayan üyeleri erişebilir. Geçmişte tek bir `SECURE` mesaj bile varsa, isteyen kişinin aktif bir oturum anahtarı olmalıdır; sunucu o mesajları isteyen kişinin anahtarıyla taze `nonce` ve yeni `seq` kullanarak yeniden şifreleyip gönderir.

### 4.3 Metin Mesajları

| Komut (`type`) | Gönderilen Veri (`data`) | Dönen Başarılı Veri (`res.data`) |
| --- | --- | --- |
| `message.send` | `{messageId, roomId?, to?, mode, aesEngine?, nonce, seq?, payload}` | `{messageId, deliveredTo}` |
| `message.ack` | `{messageId, to}` | `{messageId}` |

* **Oda Mesajı:** `roomId` doluysa mesaj odaya gider (en fazla 500 mesajlık geçmişe kaydedilir). Şifreli odada şifresiz mesaj atılamaz (`MODE_MISMATCH`).
* **Doğrudan Mesaj:** `roomId` yoksa mesaj `to` ile belirtilen kişiye (veya boşsa aynı moddaki tüm uygun kullanıcılara) gider.
* **Nasıl İletilir?** Sunucu, gelen şifreli mesajı gönderenin anahtarıyla çözer; ardından her bir alıcı için o alıcının kendi anahtarı, yeni bir `nonce` ve alıcının sıradaki `seq` numarasıyla yeniden şifreleyerek iletir. `messageId` ve asıl gönderen (`from`) bilgisi değişmez.

### 4.4 Dosya Aktarımı

| Komut (`type`) | Gönderilen Veri (`data`) | Dönen Başarılı Veri (`res.data`) |
| --- | --- | --- |
| `file.start` | `{transferId, roomId?, to?, fileName, mimeType, description?, sizeBytes, totalChunks, sha256, mode, aesEngine?}` | `{accepted:true}` |
| `file.chunk` | `{transferId, roomId?, chunkIndex, nonce, seq?, payload}` | `{chunkIndex, received:true}` |
| `file.end` | `{transferId, roomId?, senderPublicKeyBase64, authorSignatureBase64}` | `{verified:true}` |
| `file.download` | `{transferId, roomId?}` | `{complete:true}` |
| `file.cancel` | `{transferId, roomId?}` | `{cancelled:true}` |

* **Yükleme Süreci:** Dosya en fazla **64 KiB'lık parçalara** bölünür. `file.start` ile transfer başlatılır, ardından parçalar (`file.chunk`) sırayla (`0..N-1`) ve her birinin onayı beklenerek gönderilir.
* **Doğrulama ve Tamamlama:** `file.end` geldiğinde sunucu hem gönderenin yazar imzasını hem de birleştirilen dosyanın SHA-256 özetini kontrol eder. İkisi de geçerliyse dosya kaydedilir ve alıcılara `file.available` bildirimi gider.
* **İndirme Süreci:** `file.download` isteği yapıldığında sunucu dosyayı alıcıya `file.start`, `file.chunk` ve `file.end` bildirimleriyle parça parça akıtır. Şifreli indirmelerde her parça alıcının anahtarıyla yeniden şifrelenir. İstemci de dosya inince imzayı ve SHA-256 özetini son kez doğrular.

---

## 5. Sunucudan Gelen Bildirimler (`push`)

| Olay (`type`) | İçerik (`data`) ve Anlamı |
| --- | --- |
| `clients.list` | Çevrimiçi kullanıcıların güncel listesi (`clientId`, `name`, `avatarUrl?`, `secure`, `method`, `publicKeyBase64?`). |
| `chat.message` | Alıcıya göre yeniden şifrelenmiş yeni sohbet mesajı. |
| `message.ack` | Gönderilen mesajın karşı tarafa ulaştığı bilgisi (`{messageId, from}`). |
| `room.updated` | Oda ayarlarının güncellenmiş özeti. |
| `room.destroyed` | Odanın kapatıldığı bilgisi (`{roomId, reason?}`). |
| `room.members` | Odadaki üyelerin güncel listesi. |
| `file.available` | İndirilmeye hazır yeni bir dosyanın duyurusu. |
| `file.start` | İndirme akışının başladığını bildiren üst veri başlığı. |
| `file.chunk` | İndirme sırasında gelen dosya parçası. |
| `file.end` | İndirme akışının bittiğini ve doğrulama bilgilerini içeren kapanış mesajı. |

---

## 6. Varsayılan Sistem Sınırları

| Sınır Türü | Varsayılan Değer |
| --- | --- |
| WebSocket Mesaj Boyutu | 256 KiB (`KRIPTO_MAX_FRAME_BYTES` ile en fazla 1 MiB) |
| Dosya Parçası / Dosya Boyutu | Parça başına 64 KiB; dosya başına en fazla **25 MiB** (512 parça). Tamamlanan dosyalar **1 saat** saklanır. |
| Profil Resmi / Afiş | Avatar: 128 KiB, Afiş: 512 KiB (sadece PNG/JPEG/WebP/GIF). |
| Oda ve Katılım Kodu Ömrü | Oda TTL: 30 dakika; Katılım kodu TTL: 15 dakika (`null` verilirse süresiz). |
| Oda Geçmişi | En fazla 500 mesaj ve 100 dosya transferi. Sayfa başına varsayılan 30, en fazla 200 kayıt döner. |

---

## 7. Ortak Test Vektörleri

Geliştiricilerin kendi şifreleme motorlarını doğrulaması için kullanılan örnek değerler (`packages/crypto/src/test-vectors.ts`):

* **Test 1 — HKDF-SHA256:**
* `IKM`: `000102...1f` (32 bayt)
* `Salt`: 32 bayt `0x11` || 32 bayt `0x22`
* `Info`: `kripto-v1:enc:ECDH:client-1`, `L=16`
* **Beklenen Anahtar:** Hex `1c567572dcec697ff57ce645d43e2333` (Base64: `HFZ1ctzsaX/1fOZF1D4jMw==`)


* **Test 2 — AES-128-GCM (Boş AAD, boş metin):**
* Anahtar: 16 adet `00`, Nonce: 12 adet `00`
* **Beklenen Sonuç:** Şifreli metin boş, Tag: `58e2fccefa7e3061367f1d57a4e7455a`


* **Test 3 — AES-128-GCM (Boş AAD):**
* Anahtar: 16 adet `00`, Nonce: 12 adet `00`, Düz metin: 16 adet `00`
* **Beklenen Sonuç:** Şifreli metin (CT): `0388dace60b6a392f328c2b971b2fe78`, Tag: `ab6e47d42cec13bdf53a67b21257bddf` (Ağda taşınan veri: `Base64(CT || TAG)`)
