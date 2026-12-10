# Manuel AES-128-CBC ve Hazır (Node.js crypto) AES-128-CBC Karşılaştırması

- Tarih: 2026-12-10T20:17:32.107Z
- Ölçüm sayısı: 10 (ısınma: 2, ölçüme dahil değil)
- Node.js: v26.14.0
- İşletim sistemi: Windows_NT 10.0.26300 (x64)
- İşlemci: 12th Gen Intel(R) Core(TM) i5-1240P

## 1. Aynı girdi, aynı çıktı

- Açık metin: `Merhaba Dunya`
- Anahtar (hex): `02302f3a7aba80a0d2c164a0dccadd16`
- IV (hex): `00112233445566778899aabbccddeeff`
- Manuel AES çıktısı (hex): `0594329e575bd4e85eaf5d28de10767b`
- Hazır AES çıktısı (hex): `0594329e575bd4e85eaf5d28de10767b`
- Sonuç: **BİREBİR AYNI**

## 2. Hız karşılaştırması

Değerler `ortalama ± standart sapma` biçimindedir. 64 KiB, protokoldeki dosya parça boyutudur.

| Motor | Veri boyutu | Şifreleme (ms) | Çözme (ms) | Şifreleme verimi (MiB/sn) |
| :--- | ---: | ---: | ---: | ---: |
| MANUAL | 1 KiB | 0.938 ± 0.125 | 1.729 ± 0.227 | 1.04 |
| MANUAL | 64 KiB | 44.314 ± 3.967 | 85.581 ± 6.910 | 1.41 |
| MANUAL | 1 MiB | 680.457 ± 38.320 | 1321.724 ± 46.894 | 1.47 |
| LIBRARY | 1 KiB | 0.010 ± 0.007 | 0.015 ± 0.018 | 102.58 |
| LIBRARY | 64 KiB | 0.068 ± 0.010 | 0.064 ± 0.011 | 924.01 |
| LIBRARY | 1 MiB | 1.689 ± 0.195 | 1.267 ± 0.548 | 592.10 |
