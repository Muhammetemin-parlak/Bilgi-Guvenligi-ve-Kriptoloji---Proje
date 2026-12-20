# Güvenli Haberleşme Projesi

**Sunucu – İstemci – İstemci | Güvensiz ve Güvenli Mod | RSA – DH – ECDH – Kyber (ML-KEM-768) | Manuel AES-128-GCM | Wireshark Analizi**

## Klasör Yapısı ve Rol Dağılımı

```text
.
├── apps/
│   ├── server/        # Rol 1: Merkezi WebSocket Aktarım (Relay) Sunucusu (Node.js)
│   └── client/        # Rol 3: Web İstemci Uygulaması (React + Vite + Tailwind)
├── packages/
│   ├── crypto/        # Rol 2: 4 Anahtar Dağıtımı + HKDF + Manuel AES-GCM + Benchmark
│   └── protocol/      # Ortak zarf tipleri, sabitler ve Zod şemaları
├── docs/
│   ├── protocol.md           # İletişim ve kriptografi protokol sözleşmesi (v1)
│   └── gelistirme-sirasi.md  # Aşama 0–4 geliştirme sırası ve kontrol listesi
└── wireshark/         # Rol 2: .pcapng kayıtları ve yakalama notları
```

## Gereksinimler

- **Node.js** 22.18+ veya 24+ (yerleşik TypeScript desteği için)
- **pnpm** 10+

## Kurulum ve Çalıştırma

```bash
# Bağımlılıkları yükle
pnpm install

# 1. Terminal — Aktarım sunucusunu başlat (varsayılan: ws://0.0.0.0:3001)
pnpm dev:server

# 2. Terminal — İstemci arayüzünü başlat (varsayılan: http://localhost:3000)
pnpm dev:client
```

## Güvenlik Notları (Özet)

- Güvenli trafik **AES-128-GCM + AAD** kullanır (`nonce` 12 B, `payload = CT || 16 B tag`, yön bazlı `seq` sayacı); ayrı MAC/PKCS#7 yoktur. Ayrıntı: [docs/protocol.md](docs/protocol.md).
- Sunucu kimliği, ekipçe pinlenmiş dev Root CA açık anahtarıyla doğrulanır; sunucu özel anahtarı repoya girmez (`.local/` + ortam değişkenleri; bkz. sunucu `.env.example`).
- İstemci cihaz kimliği tarayıcı IndexedDB'sinde dışa aktarılamaz anahtar olarak saklanır. İstemci ayarı: `VITE_ALLOW_MISSING_FILE_SIGNATURE=1` yalnızca eski imzasız dosyaları uyarıyla indirmek için açılır (varsayılan kapalı). Sunucu adresi: `VITE_WS_URL` / `VITE_WS_HOST` / `VITE_WS_PORT`.

## Test ve Doğrulama

```bash
# Tüm paketlerde birim testlerini çalıştır
pnpm test

# Tüm paketlerde TypeScript tip kontrolü
pnpm typecheck

# İstemci üretim derlemesi
pnpm build
```

## Belgeler

- Protokol sözleşmesi ve ortak test vektörleri: [docs/protocol.md](docs/protocol.md)
- Aşamalı geliştirme planı: [docs/gelistirme-sirasi.md](docs/gelistirme-sirasi.md)
- Wireshark kayıt notları: [wireshark/README.md](wireshark/README.md)
