# Anahtar Dağıtım Yöntemleri — Benchmark Sonuçları

- Tarih: 2026-12-16T05:22:10.486Z
- Ölçüm sayısı: 10 (ısınma: 2, ölçüme dahil değil)
- Node.js: v24.22.3
- İşletim sistemi: Linux 7.3.7-2-cachyos (x64)
- İşlemci: AMD Ryzen 5 8645HS w/ Radeon 760M Graphics

Değerler `ortalama ± standart sapma` biçimindedir. Süreler ağ gecikmesini içermez,
yalnızca sunucu ve istemcinin aynı süreçte yaptığı kriptografik hesabı ölçer.

- **Anahtar üretme:** Sunucunun anahtar malzemesini üretmesi (RSA/Kyber anahtar çifti, ECDH/DH geçici çifti).
- **Anahtar değişimi:** Üretimden sonra iki tarafın da aynı AES-128 anahtarına ulaşmasına kadar geçen süre (HKDF dahil).
- **Ağa giden paket:** Sunucu verisi + istemci verisi, Base64/JSON öncesi ham bayt.

| Yöntem | Anahtar üretme (ms) | Anahtar değişimi (ms) | Ağa giden paket (bayt) |
| :--- | ---: | ---: | ---: |
| RSA-2048 | 25.327 ± 11.639 | 0.897 ± 0.166 | 550 |
| DH-2048 | 1.144 ± 0.039 | 3.642 ± 0.068 | 512 |
| ECDH | 0.061 ± 0.021 | 0.298 ± 0.054 | 130 |
| KYBER-768 | 0.455 ± 0.089 | 1.224 ± 0.118 | 2272 |
