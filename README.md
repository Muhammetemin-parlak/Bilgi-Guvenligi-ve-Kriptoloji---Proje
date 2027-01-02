<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/client/src/public/kuytu-wordmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="apps/client/src/public/kuytu-wordmark-light.svg" />
    <img alt="Kuytu" src="apps/client/src/public/kuytu-wordmark-light.svg" width="280" />
  </picture>

  <h1>Kuytu — Güvenli Haberleşme ve Dosya Aktarım Platformu</h1>

  <p>
    Merkezi aktarım sunucusu üzerinden şifreli mesajlaşma, oda yönetimi, parçalı dosya aktarımı ve canlı paket/AAD incelemesi sunan hibrit şifrelemeli haberleşme platformu.
  </p>

  <p>
    <a href="#önizleme">Önizleme</a> ·
    <a href="#öne-çıkan-özellikler">Özellikler</a> ·
    <a href="#sistem-mimarisi">Mimari</a> ·
    <a href="#kriptografi-ve-benchmark">Kriptografi ve Benchmark</a> ·
    <a href="#doğrulama-ve-testler">Doğrulama ve Testler</a> ·
    <a href="#klasör-yapısı">Klasör Yapısı</a> ·
    <a href="#kurulum-ve-çalıştırma">Kurulum</a> ·
    <a href="#belgeler">Belgeler</a>
  </p>
</div>

---

## Önizleme

https://github.com/user-attachments/assets/6dfeb8a1-aa51-4641-85db-0fff1185a179

*İki ayrı oturum (ML-KEM-768 ve ECDH) arasında oda kurulumu, şifreli sohbet, görsel kolajı, imzalı dosya aktarımı ve canlı paket inceleyici demosu.*

### Ekran Görüntüleri

| İki Kullanıcılı Şifreli Sohbet ve İmzalı Dosya | Canlı Paket, Nonce ve AAD İnceleyici |
| :---: | :---: |
| ![İki Kullanıcılı Şifreli Sohbet](docs/media/04-secure-chat-collage.png) | ![Canlı İnceleyici](docs/media/05-live-inspector.png) |
| İki ayrı kullanıcı arasında hop-by-hop şifreli sohbet, 3 görselli kolaj ve ECDSA yazar imzası doğrulaması. | Seçili `chat.message` çerçevesinin 12 B nonce, kanonik AAD, şifreli metin ve 16 B GCM etiketi. |

| Açılış Sayfası ve Mimari Özeti | Oturum Kurulumu ve ML-KEM-768 Seçimi |
| :---: | :---: |
| ![Açılış Sayfası](docs/media/01-landing.png) | ![Oturum Kurulumu](docs/media/02-setup-protocol.png) |
| Şeffaf şifreleme yaklaşımı, çalışma alanı önizlemesi ve karşılaştırma bölümleri. | Kullanıcı profili, 4 anahtar değişim yöntemi ve Manuel/Kütüphane AES motoru seçimi. |

| Aktif Oda Lobisi | Güvenlik Merkezi ve Oturum Anahtarı |
| :---: | :---: |
| ![Lobi](docs/media/03-lobby.png) | ![Güvenlik Merkezi](docs/media/06-security-center.png) |
| Herkese açık odalar, arama, yeni oda oluşturma ve 6 haneli kodla özel odaya katılım. | Aktif AES-128 oturum anahtarı, anlık anahtar yenileme ve canlı el sıkışma metrikleri. |

<details>
<summary>Sabitlenmiş Kök Sertifika ve Cihaz Kimliği ekran görüntüsü</summary>

![Kimlik Doğrulama](docs/media/07-security-identities.png)

*Sabitlenmiş Root CA ile doğrulanan sunucu sertifikası (`ECDSA P-256`) ve tarayıcı IndexedDB üzerinde dışa aktarılamaz cihaz anahtarı parmak izi.*

</details>

---

## Öne Çıkan Özellikler

* **Korumalı ve Esnek Oda Politikaları:** Herkese açık veya 6 haneli katılım kodlu özel odalar oluşturulabilir. Korumalı odalar tüm mesaj ve dosya trafiğini AES-128-GCM ile zorunlu tutar. Esnek odalarda her üye Kütüphane AES, Manuel AES veya Güvensiz (düz metin) modları arasında geçiş yapabilir.
* **Oda Yönetimi ve Güvenli Geçmiş Aktarımı:** Özel oda afişi, yaşam süresi (TTL), davet kodu üretme/iptal etme ve kurucu yetkileri (üye çıkarma/yasaklama) desteklenir. Odaya sonradan katılan veya anahtarı yenilenen üyelere şifreli sohbet geçmişi, alıcının aktif oturum anahtarı ve taze nonce değerleriyle yeniden şifrelenerek iletilir.
* **Görsel Kolajları ve Parçalı Şifreli Dosya Aktarımı:** Dosyalar 64 KiB'lık dilimlere bölünür ve her dilim ayrı 12 B nonce, artan `seq` sayacı ve kanonik AAD etiketiyle şifrelenir. Ardışık görseller otomatik kolaja dönüşür. Sunucu tarafında tek açık dosya tanıtıcısı (handle), akışlı SHA-256 doğrulaması ve toplam depolama kotası (500 MiB) uygulanır. İstemcide ise tarayıcı bellek taşmasını önleyen 150 MiB LRU önbelleği ve eşzamanlılık sınırlı WebP küçük resim kuyruğu çalışır.
* **Uçtan Uca Dosya Yazarlığı Doğrulaması:** Hop-by-hop aktarımda sunucu dosya dilimlerini yeniden şifrelese bile gönderici, dosyanın üstverisini ve SHA-256 özetini tarayıcı IndexedDB'de saklanan dışa aktarılamaz (`extractable: false`) ECDSA P-256 cihaz anahtarıyla imzalar. Alıcı imzayı doğrudan göndericinin açık anahtarıyla doğrular.
* **Canlı Paket ve AAD İnceleyici:** Uygulama içindeki İnceleyici paneli, giden ve gelen tüm WebSocket JSON-RPC çerçevelerini canlı yakalar. Mesaj satırından doğrudan ilgili şifreli pakete, 12 B nonce alanına, 16 B doğrulama etiketine ve ham JSON zarfına geçilebilir.
* **Akıllı Mesaj Arama:** Gönderici, tarih aralığı, ek türü ve şifreleme durumuna göre oda geçmişi filtrelenebilir.

---

## Sistem Mimarisi

Uygulama yıldız topolojisinde çalışır. İstemciler birbirlerinin ağ adreslerini görmez ve tüm trafik merkezi aktarım sunucusundan geçer.

```mermaid
flowchart LR
    subgraph C1["İstemci A (Tarayıcı)"]
        A1["React + WebCrypto<br/>ML-KEM-768 / AES-128-GCM<br/>IndexedDB ECDSA P-256"]
    end

    subgraph SRV["Merkezi Aktarım Sunucusu (Node.js :3001)"]
        GW["WebSocket JSON-RPC<br/>Hop-by-Hop Yeniden Şifreleme<br/>seq ve Nonce Denetimi"]
        HTTP["HTTP Medya Uçları<br/>/avatars · /banners<br/>Magic-Byte Doğrulama"]
        FS["Dosya Deposu<br/>Tek FileHandle · SHA-256<br/>500 MiB Kota"]
    end

    subgraph C2["İstemci B (Tarayıcı)"]
        B1["React + WebCrypto<br/>ECDH P-256 / AES-128-GCM<br/>IndexedDB ECDSA P-256"]
    end

    A1 <-- "ws:// · K_A · seq_A" --> GW
    GW <-- "ws:// · K_B · seq_B" --> B1
    A1 -. "GET/POST Medya" .-> HTTP
    B1 -. "GET/POST Medya" .-> HTTP
    GW <--> FS
```

### Hop-by-Hop Güvenli Mod Akışı

```mermaid
%%{init: {'sequence': {'actorMargin': 140, 'width': 185, 'messageMargin': 34, 'mirrorActors': false}}}%%
sequenceDiagram
    autonumber
    participant A as İstemci A (ML-KEM-768)
    participant S as Aktarım Sunucusu
    participant B as İstemci B (ECDH P-256)

    Note over A,B: 1. El Sıkışma ve Oturum Anahtarı Kurulumu
    A->>S: handshake (clientNonce, kapsül)
    S-->>A: serverCert + serverNonce + transcriptSignature
    Note over A: Root CA ve imza doğrulama · HKDF-SHA256 → K_A
    B->>S: handshake (clientNonce, ECDH açık anahtar)
    S-->>B: serverCert + serverNonce + transcriptSignature
    Note over B: Root CA ve imza doğrulama · HKDF-SHA256 → K_B

    Note over A,B: 2. Şifreli Mesaj ve Hop-by-Hop Yeniden Şifreleme
    A->>S: message.send (nonce_A, seq_A, AES-GCM / K_A)
    Note over S: seq ve nonce denetimi · K_A ile çöz · K_B + taze nonce_B ile şifrele
    S-->>B: chat.message (from: A, nonce_B, seq_B, AES-GCM / K_B)

    Note over A,B: 3. İletim Onayı
    B->>S: message.ack (messageId)
    S-->>A: message.ack (messageId, from: B)
```

### Medya Ayrımı ve Ağ Optimizasyonu

Avatar (128 KiB) ve oda afişleri (512 KiB) WebSocket oda yayınlarından ayrılıp aynı port üzerindeki içerik doğrulamalı (`magic-byte`, `X-Content-Type-Options: nosniff`, `Cache-Control: immutable`) HTTP uçlarına (`/avatars`, `/banners`) taşınmıştır. Gereksiz kontrol yayınlarının kaldırılmasıyla anahtar yenileme trafiği **37,4 KB'tan 4,6 KB'a (%87,7 azalma)** düşürülmüştür.

---

## Kriptografi ve Benchmark

Tüm asimetrik ve kuantum sonrası yöntemler yalnızca ortak oturum sırrı üretir. Bu sırdan **HKDF-SHA256** ile her oturuma özgü 128-bitlik AES anahtarı türetilir ve ham ortak sır bellekten sıfırlanır.

### Anahtar Dağıtım Yöntemleri

| Yöntem | Standart | Tur | Anahtar Üretme | Anahtar Değişimi | Ham Paket | Kuantum Dayanımı |
| :--- | :--- | :---: | ---: | ---: | ---: | :---: |
| **ECDH (P-256)** | NIST P-256 | 1 | `0,09 ms` | `0,45 ms` | 130 B | Hayır |
| **ML-KEM-768 (Kyber)** | NIST FIPS 203 | 2 | `0,57 ms` | `1,67 ms` | 2272 B | **Evet** |
| **DH-2048** | RFC 3526 Grup 14 | 1 | `1,14 ms` | `3,92 ms` | 512 B | Hayır |
| **RSA-2048** | OAEP SHA-256 | 2 | `44,10 ms` | `1,58 ms` | 550 B | Hayır |

### Manuel AES-128-GCM ve WebCrypto Karşılaştırması

Sıfırdan TypeScript ile yazılmış Manuel AES-128-GCM motoru (`CTR` + `GHASH`), aynı anahtar, nonce ve AAD ile WebCrypto motoruyla **bayt düzeyinde birebir aynı** çıktıyı üretir ve paketleri çapraz çözebilir.

| Motor | 1 KiB (Şifreleme) | 64 KiB (Dosya Dilimi) | 1 MiB (Şifreleme) | 64 KiB Verim |
| :--- | ---: | ---: | ---: | ---: |
| **MANUAL (Saf TS)** | `0,84 ms` | `40,66 ms` | `652,32 ms` | 1,54 MiB/sn |
| **LIBRARY (WebCrypto)** | `0,08 ms` | `0,10 ms` | `1,19 ms` | **626,57 MiB/sn (~407×)** |

*Ayrıntılı ölçüm metodolojisi ve standart sapma verileri [benchmark-results.md](packages/crypto/reports/benchmark-results.md) ve [aes-benchmark-results.md](packages/crypto/reports/aes-benchmark-results.md) dosyalarındadır.*

### Temel Güvenlik Tasarımı

* **Bütünlük ve Üstveri Bağlama:** Her şifreli çerçeve 128-bit AEAD etiketi ve kanonik AAD bağlamıyla mühürlenir.
* **Tekrar (Replay) Koruması:** Yön bazlı kesin monotonik sıra sayacı ve oturum anahtarı başına görülen nonce kaydıyla eski paketlerin veya aynı nonce değerinin tekrarı reddedilir.
* **Taşıma Katmanı Notu (`ws://`):** Uygulama katmanındaki Güvensiz/Güvenli mod farkının ve her pakette değişen 12 B nonce değerlerinin Wireshark üzerinde doğrudan incelenebilmesi için taşıma katmanı bilinçli olarak düz WebSocket bırakılmıştır.
* **Hop-by-Hop ve Yazar İmzası:** Metin ve dosya içeriği aktarım sunucusunda alıcı anahtarıyla yeniden şifrelenir. Uçtan uca kriptografik doğrulama, göndericinin cihaz anahtarıyla oluşturduğu dosya yazar imzasında sağlanır.

---

## Doğrulama ve Testler

* **Yerel Ağ Wireshark Doğrulaması:** İki bilgisayarlı yerel ağda `tcp.port == 3001` trafiği yakalanarak Güvensiz/Güvenli mod ayrımı, 4 anahtar değişim yönteminin paket boyutları ve aynı mesaj için sunucuda yeniden şifreleme (değişen `nonce`, `seq` ve şifreli gövde) paket düzeyinde doğrulandı.
* **361 Otomatik Test (54 Test Dosyası):** Gerçek sunucu alt süreçli 3-istemcili uçtan uca WebSocket testleri, kötü niyetli aktarıcı saldırı simülasyonları (sertifika değişimi, el sıkışma imzası bozma, `seq` ve nonce tekrarı) ile ortak HKDF/AES-GCM test vektörlerini kapsar.

---

## Klasör Yapısı

```text
.
├── apps/
│   ├── client/src/
│   │   ├── app/             # Uygulama kabuğu, oda yaşam döngüsü ve arayüz durumu
│   │   ├── features/        # Özellik modülleri: chat, files, inspector, rooms, session, setup, landing, members
│   │   ├── transport/       # Özel WebSocket JSON-RPC istemcisi (zaman aşımı, istek sınırı, canlı çerçeve akışı)
│   │   ├── routes/          # TanStack Router sayfa tanımları (/, /setup, /rooms, /rooms/$roomId)
│   │   ├── components/      # Paylaşımlı arayüz bileşenleri
│   │   └── __tests__/       # Gerçek sunucu alt süreçli E2E ve saldırı simülasyonu testleri
│   └── server/src/
│       ├── transport/       # Tek portlu WebSocket ve HTTP (/avatars, /banners) ağ geçidi
│       ├── router/          # JSON-RPC mesaj yönlendirici ve şema doğrulama
│       ├── controllers/     # El sıkışma, oda, sohbet geçmişi ve dosya kontrolcüleri
│       ├── core/            # Hop-by-hop aktarım motoru, session-aead (seq/nonce), yapısal loglama
│       └── store/           # Oturum, oda, medya önbelleği ve tek FileHandle dosya deposu
├── packages/
│   ├── crypto/src/
│   │   ├── key-exchange/    # RSA-2048, DH-2048, ECDH P-256, ML-KEM-768 stratejileri ve HKDF-SHA256
│   │   ├── symmetric/       # Sıfırdan Manuel AES-128-GCM ve WebCrypto motorları
│   │   ├── certificates/    # Sabitlenmiş Root CA ve sunucu sertifika doğrulaması
│   │   ├── signatures/      # ECDSA P-256 el sıkışma ve dosya yazar imzası
│   │   └── identity/        # Cihaz kimliği ve SHA-256 parmak izi yardımcıları
│   └── protocol/src/
│       └── domains/         # Oturum, el sıkışma, oda, mesaj ve dosya için ortak Zod zarf şemaları
└── docs/
    ├── protocol.md          # İletişim ve kriptografi protokol sözleşmesi (v1)
    └── media/               # Arayüz ekran görüntüleri
```

---

## Kurulum ve Çalıştırma

### Gereksinimler

* **Node.js** 22.18+ veya 24+ (yerleşik TypeScript desteği için)
* **pnpm** 10+

```bash
pnpm install
```

### Sunucu Sertifikası Hazırlığı (İlk Kurulum)

Sunucu açılışta `.local/dev-server-private-key.jwk` özel anahtarını arar. İlk kurulumda yerel geliştirme kök CA ve sunucu sertifikasını üretmek için:

```bash
pnpm --filter @kripto/crypto trust:generate --force
```

### Tek Bilgisayarda Çalıştırma

```bash
# 1. Terminal — Aktarım sunucusunu başlat (varsayılan: ws://0.0.0.0:3001)
pnpm dev:server

# 2. Terminal — İstemci arayüzünü başlat (varsayılan: http://localhost:3000)
pnpm dev:client
```

### İki Bilgisayarda (Yerel Ağ / LAN) Çalıştırma

1. **Sunucu makinesi:** Güvenlik duvarında TCP `3001` portuna izin verip sunucuyu başlatın:

```bash
pnpm dev:server
```

2. **İstemci makinesi:** Sunucu IP adresini vererek istemciyi başlatın:

```bash
VITE_WS_URL=ws://<sunucu-ip>:3001 pnpm dev:client
```

> **Secure Context (WebCrypto) Notu:** İstemci `localhost` yerine yerel ağ IP'si üzerinden düz HTTP ile açılırsa tarayıcı WebCrypto API'sini kapatır. Bu durumda tarayıcının güvensiz köken istisnası (`chrome://flags/#unsafely-treat-insecure-origin-as-secure`) üzerinden ilgili adrese izin verilmelidir.

### Test ve Doğrulama Komutları

```bash
pnpm test       # Tüm paketlerde birim ve uçtan uca testleri çalıştır
pnpm typecheck  # Tüm paketlerde TypeScript tip kontrolü
pnpm build      # İstemci üretim derlemesi
```

---

## Belgeler

* İletişim ve kriptografi protokol sözleşmesi (v1): [docs/protocol.md](docs/protocol.md)
* Anahtar dağıtım benchmark raporu: [packages/crypto/reports/benchmark-results.md](packages/crypto/reports/benchmark-results.md)
* Manuel AES-128-GCM ve WebCrypto benchmark raporu: [packages/crypto/reports/aes-benchmark-results.md](packages/crypto/reports/aes-benchmark-results.md)
