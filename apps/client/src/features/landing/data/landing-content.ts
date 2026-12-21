import type {
	ComparisonColumn,
	ComparisonSection,
	FaqItem,
	SiteFooterColumn,
	Stat,
} from "@/components/ui";
import { KEY_EXCHANGE_SPECS } from "@/lib/crypto-labels";
import { HANDSHAKE_BENCHMARKS } from "@/lib/handshake-benchmarks";
import type { MathFoundationInfo } from "../components/MathFormulaHoverCard";

export { PAGE_CONTAINER } from "@/lib/layout";

export const LANDING_STATS: Stat[] = [
	{
		value: 4,
		label: "Anahtar değişimi yöntemi",
		detail: "ECDH, Kyber-768, DH-2048, RSA-2048",
		context:
			"Anahtar türetme (HKDF-SHA256) ile 128 bit oturum anahtarı üretilir",
	},
	{
		value: 128,
		suffix: "\u00A0bit",
		label: "AES-GCM simetrik anahtar",
		detail: "Kütüphanesiz Manuel AES + WebCrypto",
		context: "12 baytlık nonce ve 16 baytlık kimlik doğrulama etiketi (AEAD)",
	},
	{
		value: 256,
		suffix: "\u00A0bit",
		label: "ECDSA kimlik ve imza",
		detail: "P-256 sunucu sertifikası ve dosya yazarlığı",
		context: "Sabitlenmiş güven kökü ve cihaza özel anahtar çifti",
	},
	{
		value: 64,
		suffix: "\u00A0KB",
		label: "Parçalı dosya dilimi",
		detail: "Tüm dosya türleri için SHA-256 parmak izi doğrulama",
		context: "Her parça ayrı nonce ve AAD etiketiyle şifrelenerek aktarılır",
	},
];

export const FAQ_ITEMS: FaqItem[] = [
	{
		id: "rooms-policy",
		question:
			"Herkese açık / özel oda ile Korumalı / Esnek oda politikası farkı nedir?",
		answer:
			"Görünürlük ve güvenlik politikası birbirinden bağımsızdır. Özel odalar 6 haneli katılım kodu isterken herkese açık odalara doğrudan girilebilir; Korumalı oda tüm mesaj ve dosya içeriklerini AES-128-GCM ile şifrelemeye zorlar, Esnek odada ise her üye Kütüphane AES, Manuel AES veya Şifresiz seçimini kendisi yapar.",
	},
	{
		id: "ws-plain",
		question: "Neden TLS (wss://) yerine düz WebSocket (ws://) kullanılıyor?",
		answer:
			"Taşıma katmanı TLS ile şifrelendiğinde Wireshark üzerinde Şifresiz ve Güvenli mod farkı gözlemlenemez. Uygulama katmanındaki AES-128-GCM şifrelemesini ve her pakette yenilenen 12 baytlık nonce değerlerini ağ trafiğinde doğrudan kanıtlamak için bilinçli olarak düz WebSocket kullanılır.",
	},
	{
		id: "hop-by-hop",
		question:
			"Hop-by-Hop şifreleme ile uçtan uca (E2EE) arasındaki fark nedir?",
		answer:
			"Hop-by-Hop mimaride her istemci merkezi aktarım sunucusuyla kendine özgü bir 128 bit oturum anahtarı kurar. Sunucu gelen paketi göndericinin anahtarıyla çözüp doğrular, ardından alıcının oturum anahtarı ve taze bir 12 baytlık nonce ile yeniden şifreleyerek iletir.",
	},
	{
		id: "manual-aes",
		question: "Manuel AES-128-GCM ile Kütüphane AES aynı çıktıyı üretir mi?",
		answer:
			"Evet. Sıfırdan yazılan Manuel AES-128-GCM motoru (CTR + GHASH), aynı anahtar, nonce ve AAD ile WebCrypto/Node kütüphanesiyle bayt düzeyinde özdeş çıktı üretir ve paketleri çapraz olarak çözebilir.",
	},
	{
		id: "inspector-panel",
		question: "İnceleyici (Inspector) paneli ne işe yarar?",
		answer:
			"Oda içindeki İnceleyici paneli, gönderilen ve alınan tüm WebSocket mesaj çerçevelerini canlı izlemenizi sağlar. Şifreli metin çıktısını, 12 baytlık nonce değerini, 16 baytlık kimlik doğrulama etiketini, AAD bağlamını ve canlı el sıkışma sürelerini doğrudan arayüzden görebilirsiniz.",
	},
	{
		id: "server-identity",
		question:
			"Bağlandığım sunucunun gerçekten doğru sunucu olduğunu nasıl anlarım?",
		answer:
			"Uygulama içinde sabitlenmiş bir güven kökü bulunur. Her el sıkışmada sunucu sertifikasını ve oturum özetine attığı imzayı gönderir; imza doğrulanmazsa bağlantı otomatik olarak kesilir ve güvenli oturum açılmaz.",
	},
	{
		id: "file-authorship",
		question: "Hop-by-Hop mimaride dosya yazarlığı nasıl uçtan uca doğrulanır?",
		answer:
			"Aktarım sunucu üzerinden yeniden şifrelense bile gönderici, paylaştığı dosyanın özetini kendi cihazında saklanan özel anahtarla imzalar. Sunucu bu imzayı değiştirmeden iletir; alıcı da doğrudan göndericinin açık anahtarıyla doğrulayarak dosyanın gerçek sahibinden geldiğinden emin olur. Bu özellik yalnızca dosyalar için geçerlidir, metin mesajlarına uygulanmaz.",
	},
	{
		id: "chunked-files",
		question: "Dosya aktarımı nasıl çalışır ve hangi türler desteklenir?",
		answer:
			"PDF, görsel, arşiv veya metin fark etmeksizin 100 MB'a kadar tüm dosya türleri 64 KB'lık dilimlere bölünerek aktarılır. Korumalı modda her dilim ayrı bir 12 baytlık nonce ile şifrelenir; aktarım sonunda hem SHA-256 özetiyle bütünlük hem de göndericinin cihaz imzasıyla yazarlık doğrulanır.",
	},
];

export const ASYMMETRIC_MATH_FOUNDATIONS: Record<
	"ecdh" | "kyber" | "dh" | "rsa",
	MathFoundationInfo
> = {
	ecdh: {
		label: "Eliptik eğri (ECDLP)",
		title: "ECDH — Eliptik Eğri Ayrık Logaritma Problemi",
		formulas: [
			"y^2 \\equiv x^3 - 3x + b \\pmod{p}",
			"S = d_A Q_B = d_B Q_A = d_A d_B G",
		],
		description:
			"NIST P-256 eğrisi üzerinde açık nokta Q = dG bilinse de gizli skaler d'yi bulmak hesaplamalı olarak imkânsızdır.",
	},
	kyber: {
		label: "Kafes tabanlı (MLWE)",
		title: "Kyber-768 — Modül Hatalı Öğrenme (Module-LWE)",
		formulas: [
			"\\mathbf{t} = \\mathbf{A}\\mathbf{s} + \\mathbf{e} \\pmod{q}",
			"n = 256,\\quad k = 3,\\quad q = 3329",
		],
		description:
			"Küçük hata vektörü e eklendiği için matris A ve sonuç t bilinse bile gizli s vektörünü geri kazanmak kuantum bilgisayarlara karşı da dayanıklıdır.",
	},
	dh: {
		label: "Ayrık logaritma (DLP)",
		title: "DH-2048 — Modüler Ayrık Logaritma Problemi",
		formulas: [
			"A = g^a \\bmod p,\\; B = g^b \\bmod p",
			"S = B^a \\equiv A^b \\equiv g^{ab} \\pmod{p}",
		],
		description:
			"RFC 3526 MODP Group 14 (2048-bit asal p) üzerinde g^a mod p değerinden üs a'yı tersine hesaplamak pratikte mümkün değildir.",
	},
	rsa: {
		label: "Çarpanlara ayırma",
		title: "RSA-2048 OAEP — Tamsayı Çarpanlara Ayırma",
		formulas: [
			"c = m^e \\bmod n,\\quad m = c^d \\bmod n",
			"n = p \\cdot q,\\quad e \\cdot d \\equiv 1 \\pmod{\\varphi(n)}",
		],
		description:
			"2048-bit bileşik sayı n'yi asal çarpanları p ve q'ya ayırmadan özel üs d hesaplanamaz; OAEP-SHA256 dolgulama seçilmiş şifreli metin saldırılarını engeller.",
	},
};

export const ASYMMETRIC_COMPARISON_COLUMNS: ComparisonColumn[] = [
	{
		id: "ecdh",
		name: "ECDH (P-256)",
		caption: "En hızlı",
		highlight: true,
	},
	{
		id: "kyber",
		name: "Kyber-768",
		caption: "Kuantum sonrası",
	},
	{
		id: "dh",
		name: "DH-2048",
		caption: "Klasik modüler",
	},
	{
		id: "rsa",
		name: "RSA-2048",
		caption: "OAEP-SHA256",
	},
];

export const ASYMMETRIC_COMPARISON_SECTIONS: ComparisonSection[] = [
	{
		id: "asymmetric-perf",
		title: "Benchmark ölçümleri (@kripto/crypto)",
		rows: [
			{
				id: "key-gen",
				feature: "Anahtar Üretimi",
				hint: "Sunucu geçici/açık anahtar üretimi",
				values: {
					ecdh: `${HANDSHAKE_BENCHMARKS.ECDH.keyGenMs.toFixed(2)} ms`,
					kyber: `${HANDSHAKE_BENCHMARKS["KYBER-768"].keyGenMs.toFixed(2)} ms`,
					dh: `${HANDSHAKE_BENCHMARKS["DH-2048"].keyGenMs.toFixed(2)} ms`,
					rsa: `${HANDSHAKE_BENCHMARKS["RSA-2048"].keyGenMs.toFixed(2)} ms`,
				},
			},
			{
				id: "exchange",
				feature: "Anahtar Değişimi",
				hint: "Ortak sır + HKDF-SHA256 türetme",
				values: {
					ecdh: `${HANDSHAKE_BENCHMARKS.ECDH.exchangeMs.toFixed(2)} ms`,
					kyber: `${HANDSHAKE_BENCHMARKS["KYBER-768"].exchangeMs.toFixed(2)} ms`,
					dh: `${HANDSHAKE_BENCHMARKS["DH-2048"].exchangeMs.toFixed(2)} ms`,
					rsa: `${HANDSHAKE_BENCHMARKS["RSA-2048"].exchangeMs.toFixed(2)} ms`,
				},
			},
			{
				id: "packet-bytes",
				feature: "El Sıkışma Boyutu",
				hint: "Base64 öncesi ham bayt toplamı",
				values: {
					ecdh: `${HANDSHAKE_BENCHMARKS.ECDH.packetBytes} B`,
					kyber: `${HANDSHAKE_BENCHMARKS["KYBER-768"].packetBytes} B`,
					dh: `${HANDSHAKE_BENCHMARKS["DH-2048"].packetBytes} B`,
					rsa: `${HANDSHAKE_BENCHMARKS["RSA-2048"].packetBytes} B`,
				},
			},
		],
	},
	{
		id: "asymmetric-props",
		title: "Protokol özellikleri",
		rows: [
			{
				id: "rounds",
				feature: "İletişim Turu",
				values: {
					ecdh: `${KEY_EXCHANGE_SPECS.ECDH.rounds} Tur`,
					kyber: `${KEY_EXCHANGE_SPECS["KYBER-768"].rounds} Tur`,
					dh: `${KEY_EXCHANGE_SPECS["DH-2048"].rounds} Tur`,
					rsa: `${KEY_EXCHANGE_SPECS["RSA-2048"].rounds} Tur`,
				},
			},
			{
				id: "quantum",
				feature: "Kuantum Dayanıklılığı",
				hint: "NIST FIPS 203 (ML-KEM-768)",
				values: {
					ecdh: false,
					kyber: true,
					dh: false,
					rsa: false,
				},
			},
			{
				id: "hkdf",
				feature: "HKDF-SHA256 (128 bit AES)",
				values: {
					ecdh: true,
					kyber: true,
					dh: true,
					rsa: true,
				},
			},
		],
	},
];

export const SYMMETRIC_COMPARISON_COLUMNS: ComparisonColumn[] = [
	{
		id: "library",
		name: "Kütüphane AES",
		caption: "WebCrypto / Node",
		highlight: true,
	},
	{
		id: "manual",
		name: "Manuel AES",
		caption: "Sıfırdan TypeScript",
	},
];

export const SYMMETRIC_COMPARISON_SECTIONS: ComparisonSection[] = [
	{
		id: "aes-perf",
		title: "Hız ve verim (@kripto/crypto AES)",
		rows: [
			{
				id: "aes-1k",
				feature: "1 KB Şifreleme / Çözme",
				values: {
					library: "0.01 ms / 0.01 ms",
					manual: "0.60 ms / 1.14 ms",
				},
			},
			{
				id: "aes-64k",
				feature: "64 KB Parça (Dosya Dilimi)",
				hint: "Protokoldeki dosya aktarım parça boyutu",
				values: {
					library: "0.06 ms / 0.05 ms",
					manual: "29.50 ms / 63.42 ms",
				},
			},
			{
				id: "aes-1m",
				feature: "1 MB Şifreleme / Çözme",
				values: {
					library: "0.90 ms / 0.41 ms",
					manual: "468.60 ms / 1010.48 ms",
				},
			},
			{
				id: "aes-throughput",
				feature: "64 KB Şifreleme Verimi",
				values: {
					library: "1100.7 MB/sn",
					manual: "2.1 MB/sn",
				},
			},
		],
	},
	{
		id: "aes-compat",
		title: "Uyumluluk ve tasarım",
		rows: [
			{
				id: "byte-identical",
				feature: "Bayt Düzeyinde Özdeş Çıktı",
				hint: "Aynı anahtar + nonce + AAD ile çapraz çözme",
				values: {
					library: true,
					manual: true,
				},
			},
			{
				id: "gcm-aead",
				feature: "AES-128-GCM + AAD (AEAD)",
				hint: "Açık üst veriyi etikete bağlar, dolgu kullanmaz",
				values: {
					library: true,
					manual: true,
				},
			},
			{
				id: "hw-accel",
				feature: "Donanım Hızlandırma (AES-NI)",
				hint: "İşlemcinin yerleşik AES komutlarını kullanır",
				values: {
					library: true,
					manual: false,
				},
			},
			{
				id: "zero-dep",
				feature: "Sıfırdan Yazılmış AES Adımları",
				hint: "Kütüphanesiz S-Box ve MixColumns uygulaması",
				values: {
					library: false,
					manual: true,
				},
			},
		],
	},
];

export const FOOTER_COLUMNS: SiteFooterColumn[] = [
	{
		title: "Uygulama",
		links: [
			{ label: "Ana Sayfa" },
			{ label: "Özellikler", href: "#ozellikler" },
			{ label: "Odalar" },
		],
	},
	{
		title: "Mimari",
		links: [
			{ label: "Güvenlik", href: "#guvenlik" },
			{ label: "Aktarım Akışı", href: "#aktarim-akisi" },
			{ label: "Çalışma Modları", href: "#mimari" },
			{ label: "Dosya Aktarımı", href: "#dosya-aktarimi" },
		],
	},
	{
		title: "Kriptografi",
		links: [
			{ label: "Anahtar Yöntemleri", href: "#yontemler" },
			{ label: "AES-128-GCM", href: "#yontemler" },
			{ label: "Sıkça Sorulanlar", href: "#sss" },
		],
	},
];
