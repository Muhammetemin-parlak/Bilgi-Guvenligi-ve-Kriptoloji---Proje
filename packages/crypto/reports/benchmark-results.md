# Anahtar Dağıtım Yöntemleri — Benchmark Sonuçları

- Tarih: 2026-12-20T13:02:04.850Z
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
| RSA-2048 | 44.102 ± 18.837 | 1.579 ± 0.322 | 550 |
| DH-2048 | 1.144 ± 0.075 | 3.917 ± 0.193 | 512 |
| ECDH | 0.089 ± 0.018 | 0.448 ± 0.065 | 130 |
| KYBER-768 | 0.567 ± 0.151 | 1.672 ± 0.384 | 2272 |
