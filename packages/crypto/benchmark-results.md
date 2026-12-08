# Anahtar Dağıtım Yöntemleri — Benchmark Sonuçları

- Tarih: 2026-12-08T09:04:58.184Z
- Ölçüm sayısı: 10 (ısınma: 2, ölçüme dahil değil)
- Node.js: v26.14.0
- İşletim sistemi: Windows_NT 10.0.26300 (x64)
- İşlemci: 12th Gen Intel(R) Core(TM) i5-1240P

Değerler `ortalama ± standart sapma` biçimindedir. Süreler ağ gecikmesini içermez,
yalnızca sunucu ve istemcinin aynı süreçte yaptığı kriptografik hesabı ölçer.

- **Anahtar üretme:** Sunucunun anahtar malzemesini üretmesi (RSA/Kyber anahtar çifti, ECDH/DH geçici çifti).
- **Anahtar değişimi:** Üretimden sonra iki tarafın da aynı AES-128 anahtarına ulaşmasına kadar geçen süre (HKDF dahil).
- **Ağa giden paket:** Sunucu verisi + istemci verisi, Base64/JSON öncesi ham bayt.

| Yöntem | Anahtar üretme (ms) | Anahtar değişimi (ms) | Ağa giden paket (bayt) |
| :--- | ---: | ---: | ---: |
| RSA-2048 | 34.157 ± 15.067 | 1.552 ± 0.290 | 550 |
| DH-2048 | 1.321 ± 0.395 | 4.373 ± 0.431 | 512 |
| ECDH | 0.100 ± 0.024 | 0.519 ± 0.147 | 130 |
| KYBER-768 | 0.656 ± 0.155 | 1.829 ± 0.579 | 2272 |
