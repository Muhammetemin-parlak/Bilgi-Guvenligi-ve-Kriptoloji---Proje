# Wireshark Paket Yakalama Kayıtları

Bu klasör, en az iki bilgisayar arasında alınan `.pcapng` ağ kayıtlarını ve rapor ekran görüntülerini saklamak için kullanılır.

## Önerilen Dosya Adları

- `insecure-mode.pcapng` — Güvensiz modda metin mesajı ve PDF aktarımı (içerik açıkça okunur).
- `secure-mode.pcapng` — Güvenli modda el sıkışma + AES-128-CBC şifreli metin ve PDF aktarımı (`payload` şifreli, `iv` her pakette farklı).

## Hızlı Yakalama Notları

1. Sunucu bilgisayarı yerel ağ IP adresinde (ör. `ws://192.168.1.x:3001`) çalıştırılır.
2. Wireshark üzerinde ilgili ağ arayüzü (Wi-Fi / Ethernet) seçilir.
3. Görüntüleme filtresi olarak `tcp.port == 3001` veya `websocket` kullanılır.
4. Yakalama hem istemci hem sunucu bilgisayarından doğrulanır.
