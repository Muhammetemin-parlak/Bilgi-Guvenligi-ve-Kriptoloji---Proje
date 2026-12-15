import type { FaqItem, SiteFooterColumn, Stat } from "@/components/ui";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { HANDSHAKE_BENCHMARKS } from "@/lib/handshake-benchmarks";

export { PAGE_CONTAINER } from "@/lib/layout";

export const LANDING_STATS: Stat[] = [
	{
		value: 4,
		label: "Anahtar Değişimi Yöntemi",
		detail: "ECDH, Kyber-768, DH-2048, RSA-2048",
		context: "Tüm yöntemler HKDF-SHA256 ile 128-bit anahtar üretir",
	},
	{
		value: 128,
		suffix: " bit",
		label: "AES-CBC Simetrik Anahtar",
		detail: "Kütüphanesiz Manuel AES + WebCrypto",
		context: "PKCS#7 dolgulama ve her pakette taze 16 bayt IV",
	},
	{
		value: 64,
		suffix: " KB",
		label: "Parçalı Dosya Dilimi",
		detail: "Tüm dosya türleri için SHA-256 doğrulama",
		context: "Her parça bağımsız IV ile şifrelenerek aktarılır",
	},
	{
		value: HANDSHAKE_BENCHMARKS["KYBER-768"].exchangeMs,
		decimals: 2,
		suffix: " ms",
		label: "Kyber-768 Değişim Süresi",
		detail: `${KEY_EXCHANGE_SPECS["KYBER-768"].standard} örnek ölçümü`,
		context: "Kuantum sonrası anahtar kapsülleme",
		visual: {
			kind: "trend",
			values: [18, 22, 16, 14, 12, 10, 9],
		},
	},
];

export interface LandingKeyExchangeCard {
	title: string;
	description: string;
	meta: string;
	packetBytes: string;
}

export const KEY_EXCHANGE_CARDS: LandingKeyExchangeCard[] = [
	{
		title: "ECDH (NIST P-256)",
		description: "Eliptik eğri üzerinde en hızlı ve en hafif oturum kurulumu.",
		meta: `Ortak Hesaplama · ${KEY_EXCHANGE_SPECS.ECDH.rounds} Tur`,
		packetBytes: `${KEY_EXCHANGE_SPECS.ECDH.typicalPacketBytes} B el sıkışma`,
	},
	{
		title: "Kyber (ML-KEM-768)",
		description: "NIST FIPS 203 kuantum sonrası anahtar kapsülleme standardı.",
		meta: `Kapsülleme · ${KEY_EXCHANGE_SPECS["KYBER-768"].rounds} Tur`,
		packetBytes: `${KEY_EXCHANGE_SPECS["KYBER-768"].typicalPacketBytes} B el sıkışma`,
	},
	{
		title: "Diffie-Hellman (DH-2048)",
		description: "2048-bit asal modül üzerinde klasik ortak sır hesabı.",
		meta: `Ortak Hesaplama · ${KEY_EXCHANGE_SPECS["DH-2048"].rounds} Tur`,
		packetBytes: `${KEY_EXCHANGE_SPECS["DH-2048"].typicalPacketBytes} B el sıkışma`,
	},
	{
		title: "RSA-2048 (OAEP-SHA256)",
		description: "Sunucu açık anahtarıyla şifreli oturum sırrı paketleme.",
		meta: `Sır Paketleme · ${KEY_EXCHANGE_SPECS["RSA-2048"].rounds} Tur`,
		packetBytes: `${KEY_EXCHANGE_SPECS["RSA-2048"].typicalPacketBytes} B el sıkışma`,
	},
];

export const FAQ_ITEMS: FaqItem[] = [
	{
		id: "rooms-policy",
		question:
			"Herkese açık / özel oda ile Güvenli / Üye Seçimli mod farkı nedir?",
		answer:
			"Görünürlük ve şifreleme politikası birbirinden bağımsızdır. Özel odalar 6 haneli katılım kodu isterken herkese açık odalara doğrudan girilebilir; Güvenli mod odadaki tüm gönderimleri AES-128-CBC'ye zorlar, Üye Seçimli modda ise her üye mesaj bazında Manuel AES, Kütüphane AES veya Şifresiz seçimini kendisi yapar.",
	},
	{
		id: "ws-plain",
		question: "Neden TLS (wss://) yerine düz WebSocket (ws://) kullanılıyor?",
		answer:
			"Taşıma katmanı TLS ile şifrelendiğinde Wireshark üzerinde Şifresiz ve Güvenli mod farkı gözlemlenemez. Uygulama katmanındaki AES-128-CBC şifrelemesini ve her pakette yenilenen 16 baytlık IV değerlerini ağ trafiğinde doğrudan kanıtlamak için bilinçli olarak düz WebSocket kullanılır.",
	},
	{
		id: "hop-by-hop",
		question:
			"Hop-by-Hop şifreleme ile uçtan uca (E2EE) arasındaki fark nedir?",
		answer:
			"Hop-by-Hop mimaride her istemci merkezi aktarım sunucusuyla kendine özgü bir 128-bit oturum anahtarı kurar. Sunucu gelen paketi göndericinin anahtarıyla çözüp doğrular, ardından alıcının oturum anahtarı ve taze bir 16 baytlık IV ile yeniden şifreleyerek iletir.",
	},
	{
		id: "manual-aes",
		question: "Manuel AES-128-CBC ile Kütüphane AES aynı çıktıyı üretir mi?",
		answer:
			"Evet. Sıfırdan yazılan Manuel AES-128-CBC motoru (PKCS#7 dolgulama dahil), aynı anahtar ve IV ile WebCrypto/Node kütüphanesiyle bayt düzeyinde özdeş çıktı üretir ve paketleri çapraz olarak çözebilir.",
	},
	{
		id: "inspector-panel",
		question: "İnceleyici (Inspector) paneli ne işe yarar?",
		answer:
			"Oda içindeki İnceleyici paneli, gönderilen ve alınan tüm Envelope v1 WebSocket çerçevelerini canlı izlemenizi sağlar. Mesajların şifreli Base64 yükünü, 16 baytlık IV değerini, el sıkışma boyutlarını ve 1 bitlik bozulma (tamper) testini doğrudan arayüzden inceleyebilirsiniz.",
	},
	{
		id: "chunked-files",
		question: "Dosya aktarımı nasıl çalışır ve hangi türler desteklenir?",
		answer:
			"PDF, görsel, arşiv veya metin fark etmeksizin 100 MB'a kadar tüm dosya türleri 64 KB'lık dilimlere bölünerek aktarılır. Güvenli modda her dilim ayrı bir 16 baytlık IV ile şifrelenir ve aktarım sonunda SHA-256 özetiyle veri bütünlüğü doğrulanır.",
	},
];

export const FOOTER_COLUMNS: SiteFooterColumn[] = [
	{
		title: "Uygulama",
		links: [
			{ label: "Ana Sayfa" },
			{ label: "Odalar" },
			{ label: "Genel Sohbet" },
			{ label: "Özel Oda Örneği" },
		],
	},
	{
		title: "Mimari",
		links: [
			{ label: "Çalışma Modları", href: "#mimari" },
			{ label: "Anahtar Yöntemleri", href: "#yontemler" },
			{ label: "Sıkça Sorulanlar", href: "#sss" },
		],
	},
	{
		title: "Bileşenler",
		links: [
			{ label: "Güvenli Mod (AES-128)", href: "#mimari" },
			{ label: "Parçalı Dosya Aktarımı", href: "#mimari" },
			{ label: "Kyber (ML-KEM-768)", href: "#yontemler" },
		],
	},
];
