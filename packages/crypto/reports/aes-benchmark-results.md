# Manuel AES-128-CBC ve Hazır (Node.js crypto) AES-128-CBC Karşılaştırması

- Tarih: 2026-12-16T05:35:21.436Z
- Ölçüm sayısı: 10 (ısınma: 2, ölçüme dahil değil)
- Node.js: v24.22.3
- İşletim sistemi: Linux 7.3.7-2-cachyos (x64)
- İşlemci: AMD Ryzen 5 8645HS w/ Radeon 760M Graphics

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
| MANUAL | 1 KiB | 0.596 ± 0.096 | 1.142 ± 0.127 | 1.64 |
| MANUAL | 64 KiB | 29.500 ± 1.803 | 63.423 ± 2.949 | 2.12 |
| MANUAL | 1 MiB | 468.597 ± 20.911 | 1010.477 ± 34.121 | 2.13 |
| LIBRARY | 1 KiB | 0.010 ± 0.006 | 0.007 ± 0.003 | 94.55 |
| LIBRARY | 64 KiB | 0.057 ± 0.009 | 0.053 ± 0.034 | 1100.65 |
| LIBRARY | 1 MiB | 0.897 ± 0.373 | 0.410 ± 0.491 | 1115.10 |
