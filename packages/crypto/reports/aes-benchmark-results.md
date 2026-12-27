# Manuel AES-128-GCM ve WebCrypto AES-128-GCM Karşılaştırması

- Tarih: 2026-12-20T13:02:22.120Z
- Ölçüm sayısı: 10 (ısınma: 2, ölçüme dahil değil)
- Node.js: v26.14.0
- İşletim sistemi: Windows_NT 10.0.26300 (x64)
- İşlemci: 12th Gen Intel(R) Core(TM) i5-1240P

## 1. Aynı girdi, aynı çıktı

- Açık metin: `Merhaba Dunya`
- Anahtar (hex): `02302f3a7aba80a0d2c164a0dccadd16`
- Nonce (hex, 12 bayt): `000102030405060708090a0b`
- AAD: `kripto-benchmark-aad`
- Manuel AES-GCM çıktısı (şifreli veri + 16 bayt etiket, hex): `6b05c3f4cfa022d5dfa959dfa0ab73aa59f9a42629302fc2f9c180dcf2`
- WebCrypto AES-GCM çıktısı (şifreli veri + 16 bayt etiket, hex): `6b05c3f4cfa022d5dfa959dfa0ab73aa59f9a42629302fc2f9c180dcf2`
- Sonuç: **BİREBİR AYNI**

## 2. Hız karşılaştırması

Değerler `ortalama ± standart sapma` biçimindedir. 64 KiB, protokoldeki dosya parça boyutudur.
Şifreleme süresi etiket üretimini (GHASH), çözme süresi etiket doğrulamasını da içerir.

| Motor | Veri boyutu | Şifreleme (ms) | Çözme (ms) | Şifreleme verimi (MiB/sn) |
| :--- | ---: | ---: | ---: | ---: |
| MANUAL | 1 KiB | 0.835 ± 0.116 | 0.805 ± 0.078 | 1.17 |
| MANUAL | 64 KiB | 40.664 ± 4.452 | 39.639 ± 2.976 | 1.54 |
| MANUAL | 1 MiB | 652.324 ± 41.878 | 651.661 ± 34.969 | 1.53 |
| LIBRARY | 1 KiB | 0.078 ± 0.026 | 0.077 ± 0.034 | 12.45 |
| LIBRARY | 64 KiB | 0.100 ± 0.087 | 0.102 ± 0.048 | 626.57 |
| LIBRARY | 1 MiB | 1.193 ± 0.269 | 1.130 ± 0.254 | 837.97 |
