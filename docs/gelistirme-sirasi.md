# Geliştirme Sırası ve Ekip İş Planı

> Bu plan, 3 kişilik ekipte **Sunucu**, **Anahtar Dağıtımı & Wireshark** ve **İstemci** rollerinin birbirini beklemeden paralel ilerlemesi ve her aşamada doğrulanabilir çıktı üretmesi için hazırlanmıştır.

---

## 1. Rol Dağılımı ve Klasör Sınırları

```text
.
├── docs/
│   ├── protocol.md          # Ortak protokol ve kripto sözleşmesi
│   └── gelistirme-sirasi.md # Bu dosya
├── apps/
│   ├── server/              # Rol 1: Aktarım (Relay) Sunucusu (@kripto/server)
│   └── client/              # Rol 3: Web İstemci Uygulaması (@kripto/client)
├── packages/
│   ├── crypto/              # Rol 2: 4 Anahtar Dağıtımı + HKDF + Manuel AES (@kripto/crypto)
│   └── protocol/            # Ortak zarf tipleri ve Zod şemaları (@kripto/protocol)
├── wireshark/               # Rol 2: .pcapng kayıtları ve ekran görüntüleri
└── README.md                # Kurulum, çalıştırma ve bilgisayar topolojisi
```

- **Rol 1 — Sunucu (`apps/server/`):** WebSocket sunucusu, oturum tablosu, zarf doğrulama, el sıkışma sunucu tarafı, Hop-by-Hop mesaj çözme/yeniden şifreleme, parçalı PDF kaydetme/gönderme, sunucu konsol logları.
- **Rol 2 — Anahtar Dağıtımı, Manuel AES ve Wireshark (`packages/crypto/`, `wireshark/`):** RSA-2048, DH-2048, ECDH (P-256), ML-KEM-768 (Kyber) modülleri, HKDF-SHA256, kütüphanesiz Manuel AES-128-CBC + hazır AES eşitlik testleri, 10 ölçüm ortalaması benchmark scripti, iki bilgisayarda `.pcapng` yakalamaları.
- **Rol 3 — İstemci (`apps/client/`):** Bağlantı ekranı (IP/port, kullanıcı adı, mod ve yöntem seçimi), WebSocket istemcisi ve istek-yanıt eşleştirme, el sıkışma istemci tarafı, sohbet ekranı, PDF seçme/yükleme/indirme, Manuel/Hazır AES geçişi ve durum göstergesi.

---

## 2. Git ve Branch Akışı

- `main` dalına doğrudan geliştirme yapmak yerine her aşama için rol bazlı kısa ömürlü branch açılır:
  - `feat/server-<konu>`
  - `feat/crypto-<konu>`
  - `feat/client-<konu>`
- Her özellik tamamlandığında küçük ve açıklayıcı commit'lerle **Pull Request (PR)** açılır, diğer ekip üyelerinden biri inceleyip onayladıktan sonra `main`'e birleştirilir.
- Her ekip üyesi kendi klasöründeki kodları kendi GitHub hesabıyla commit eder; başka bir rolde hata tespit edilirse doğrudan kod üzerine yazmak yerine PR yorumu veya issue açılır.

---

## 3. Aşamalı Geliştirme Sırası

### Aşama 0 — Kurulum ve Protokol Anlaşması (Başlangıç)
**Hedef:** Depo iskeletini ve ortak sözleşmeyi sabitlemek.

- [x] Monorepo iskeleti (`pnpm-workspace.yaml`, `tsconfig.base.json`, `README.md`, `docs/protocol.md`, `docs/gelistirme-sirasi.md`).
- [x] `apps/server/`, `apps/client/`, `packages/crypto/`, `packages/protocol/` çalışan başlangıç iskeletleri.
- [ ] İlk commit ve `main` dalına push + ekip üyelerinin klonlayıp `pnpm install && pnpm test` doğrulaması yapması.

---

### Aşama 1 — Güvensiz Mod: Metin Mesajlaşma (İlk Çalışan Sistem)
**Hedef:** Şifrelemeyi beklemeden iki istemcinin sunucu üzerinden düz metin konuşmasını sağlamak.

- **Rol 1 (`apps/server/`):**
  - [ ] `ws://` sunucusunda `?clientId=&name=` ile istemci kaydı (`SessionStore`).
  - [ ] Zarf (`req`/`res`/`push`) ayrıştırma ve temel hata kodları (`BAD_FRAME`, `UNKNOWN_TYPE`).
  - [ ] Bağlı istemci listesini yayınlama (`clients.list`).
  - [ ] `message.send` (`mode: "INSECURE"`) alma, metni sunucu ekranına yazdırma, hedef istemciye `chat.message` push etme ve gönderene `res` (ACK) dönme.
  - [ ] Bağlantı kopunca oturumu güvenli silme (eski soketin yeni soketi silmemesi kontrolü).
- **Rol 3 (`apps/client/`):**
  - [ ] Bağlantı formu (Sunucu IP/Port, kullanıcı adı, şimdilik `INSECURE` mod).
  - [ ] İstek-yanıt (`id`/`re`) eşleştirmeli WebSocket istemci katmanı.
  - [ ] Çevrimiçi kullanıcı listesi ve metin gönderme/alma arayüzü.
- **Rol 2 (`packages/crypto/` — paralel):**
  - [ ] `HKDF-SHA256` implementasyonu ve `protocol.md` Vektör 1 doğrulaması.
  - [ ] 4 anahtar değişimi yönteminin (ECDH, DH-2048, RSA-2048, ML-KEM-768) bağımsız fonksiyonları ve yerel birim testleri (istemci + sunucu tarafının aynı 16 baytlık anahtarı ürettiğini kanıtlayan testler).

**Bitti kriteri:** 2 bilgisayarda (1 sunucu + 2 istemci) Güvensiz Mod metin sohbeti çalışıyor; `packages/crypto/` altında 4 anahtar değişiminin birim testleri yeşil.

---

### Aşama 2 — Güvensiz Mod: PDF Aktarımı + Kütüphanesiz Manuel AES
**Hedef:** Dosya transferini tamamlamak, Manuel AES'i bitirmek ve ilk Wireshark kaydını almak.

- **Rol 1 (`apps/server/`):**
  - [ ] İstemci başına sıralı mesaj işleme kuyruğu (dosya parçalarının sırasının karışmaması için).
  - [ ] `file.start`, `file.chunk`, `file.end` akışı: parçaları geçici dosyada birleştirme, `SHA-256` doğrulama, diske kaydetme, alıcıya `file.available` gönderme.
  - [ ] `file.download` isteğinde dosyayı 64 KiB dilimler halinde alıcıya geri gönderme.
- **Rol 3 (`apps/client/`):**
  - [ ] PDF dosya seçme, istemcide `SHA-256` hesaplama, 64 KiB dilimlere bölerek `file.start` → `file.chunk` (ilerleme çubuğu) → `file.end` gönderme.
  - [ ] Gelen `file.available` kartını gösterme ve **"İndir"** butonuyla `file.download` başlatıp indirilen PDF'i kaydetme.
- **Rol 2 (`packages/crypto/` + `wireshark/`):**
  - [ ] Kütüphanesiz **Manuel AES-128-CBC + PKCS#7** (Key Expansion, SubBytes, ShiftRows, MixColumns, AddRoundKey, ters işlemler).
  - [ ] Hazır kütüphane AES-128-CBC sarmalayıcısı.
  - [ ] `protocol.md` Vektör 2 ve Vektör 3 testleri + rastgele girdilerle **Manuel AES ↔ Hazır AES çapraz uyumluluk testi** (biri şifreler, diğeri çözer).
  - [ ] İki bilgisayarda **Güvensiz Mod** (metin + PDF) Wireshark yakalaması (`wireshark/insecure-mode.pcapng`).

**Bitti kriteri:** Güvensiz Mod'da metin ve PDF transferi hatasız çalışıyor, Manuel AES tüm test vektörlerinden geçiyor ve ilk `.pcapng` kaydı repoda.

---

### Aşama 3 — Güvenli Mod Entegrasyonu (El Sıkışma + Hop-by-Hop AES)
**Hedef:** `@kripto/crypto` modülünü sunucu ve istemciye bağlayıp 4 yöntemle uçtan uca çalışan Güvenli Mod'u tamamlamak.

- **Rol 1 (`apps/server/`):**
  - [ ] `handshake.server-key` (RSA-2048, KYBER-768) ve `handshake.complete` (tüm 4 yöntem) uç noktaları; üretilen 16 baytlık anahtarın `session.key` olarak saklanması.
  - [ ] `SECURE` mod politika denetimi (güvenli oturuma şifresiz paket gelirse `MODE_MISMATCH` hatası).
  - [ ] `message.send`: Gönderenin `session.key`'i ile çözme, düz metni sunucu ekranına yazdırma, alıcının `session.key`'i + yeni 16 bayt IV ile yeniden şifreleyip `chat.message` gönderme.
  - [ ] `file.chunk` / `file.download`: Yüklemede gelen şifreli parçaları gönderenin anahtarıyla çözüp kaydetme; indirmede alıcının anahtarı + yeni IV ile şifreleyerek gönderme.
- **Rol 3 (`apps/client/`):**
  - [ ] Bağlantı ekranında **Mod seçimi** (`INSECURE` / `SECURE`) ve **4 Anahtar Yöntemi seçimi** (`RSA-2048`, `DH-2048`, `ECDH`, `KYBER-768`).
  - [ ] Bağlantı açılır açılmaz seçili yöntemle el sıkışmayı otomatik yürütme ve 16 baytlık oturum anahtarını saklama.
  - [ ] Metin ve 64 KiB PDF parçalarını şifreleyip gönderme, gelenleri çözme.
  - [ ] **Manuel AES / Hazır AES** motor seçici ve ekranda aktif yöntem / süre bilgisi gösterimi.
- **Rol 2 (`packages/crypto/`):**
  - [ ] Sunucu ve istemci entegrasyonunda 4 yöntemin tamamında canlı doğrulama.
  - [ ] Her 4 yöntem için **10 ölçüm ortalaması** üreten otomatik benchmark scripti (`keyGenMs`, `exchangeMs`, `packetBytes`).

**Bitti kriteri:** 4 anahtar değişim yönteminin her biriyle hem Manuel AES hem Hazır AES kullanılarak metin ve PDF transferi 2 bilgisayarda sorunsuz çalışıyor.

---

### Aşama 4 — Wireshark Analizi, Ölçümler ve Final Teslimi
**Hedef:** Ödev teslim paketini (kod, `.pcapng`, `README.md`, PDF rapor) eksiksiz tamamlamak.

- **Rol 2 (`wireshark/` + `packages/crypto/`):**
  - [ ] 2 bilgisayarda **Güvenli Mod** (metin + PDF) Wireshark kaydı (`wireshark/secure-mode.pcapng`).
  - [ ] Güvensiz vs. Güvenli mod paket ekran görüntüleri.
  - [ ] 4 yöntem için 10 ölçüm ortalaması nihai tablosu ve Manuel vs. Hazır AES karşılaştırma çıktısı.
- **Rol 1 + Rol 3 (`README.md` + son kontroller):**
  - [ ] `README.md`: Gereksinimler, kurulum, hangi bilgisayarda hangi komutun çalıştırılacağı, IP/port ve güvenlik duvarı notları.
  - [ ] Temiz bir klon üzerinden kurulum ve çalıştırma provası.
- **Ortak (PDF Rapor — 6–10 sayfa):**
  - [ ] Şablondaki 9 bölüm + Ekler.

---

## 4. Hızlı Kontrol Listesi

| Kontrol | Doğrulama Yöntemi |
| :--- | :--- |
| Aynı mesaj 2 kez gidince ağda farklı mı? | Wireshark'ta ardışık iki `chat.message` paketinin `iv` ve `payload` alanlarının farklı olması |
| Hop-by-Hop gerçekten farklı anahtarlarla mı? | İstemci A → Sunucu paketindeki `payload` ile Sunucu → İstemci B paketindeki `payload`'un farklı olması |
| Manuel AES kütüphaneyle uyumlu mu? | İstemci `MANUAL`, Sunucu `LIBRARY` seçiliyken mesaj ve PDF'in hatasız açılması |
| PDF bozulmadan ulaşıyor mu? | Gönderilen ve indirilen PDF'lerin `sha256sum` değerlerinin birebir eşit olması |
| 10 ölçüm ortalaması hazır mı? | 4 yöntemin her biri için `keyGenMs`, `exchangeMs`, `packetBytes` değerlerinin tabloda olması |
