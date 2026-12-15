# Manuel AES-128-CBC ve Hazır (Node.js crypto) AES-128-CBC Karşılaştırması

- Tarih: 2026-12-15T13:46:59.310Z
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
| MANUAL | 1 KiB | 0.951 ± 0.128 | 1.797 ± 0.187 | 1.03 |
| MANUAL | 64 KiB | 48.944 ± 3.736 | 99.232 ± 6.719 | 1.28 |
| MANUAL | 1 MiB | 874.290 ± 24.344 | 1667.856 ± 69.181 | 1.14 |
| LIBRARY | 1 KiB | 0.023 ± 0.011 | 0.031 ± 0.034 | 42.40 |
| LIBRARY | 64 KiB | 0.102 ± 0.019 | 0.114 ± 0.016 | 610.95 |
| LIBRARY | 1 MiB | 1.945 ± 0.521 | 1.458 ± 0.608 | 514.12 |
