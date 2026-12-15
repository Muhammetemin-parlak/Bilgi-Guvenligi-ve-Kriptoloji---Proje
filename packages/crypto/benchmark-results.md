# Anahtar Dağıtım Yöntemleri — Benchmark Sonuçları

- Tarih: 2026-12-15T13:46:25.008Z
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
| RSA-2048 | 50.139 ± 20.013 | 1.735 ± 0.426 | 550 |
| DH-2048 | 1.651 ± 0.185 | 5.614 ± 0.729 | 512 |
| ECDH | 0.208 ± 0.087 | 0.980 ± 0.482 | 130 |
| KYBER-768 | 0.669 ± 0.143 | 2.043 ± 0.649 | 2272 |
