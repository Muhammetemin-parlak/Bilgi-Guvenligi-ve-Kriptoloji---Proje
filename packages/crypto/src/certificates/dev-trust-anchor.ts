/**
 * ÜRETİLMİŞ DOSYA, elle düzenlemeyin: `pnpm --filter @kripto/crypto trust:generate` ile üretilir.
 *
 * Pinlenmiş geliştirme Root CA'sının AÇIK anahtarını içerir (özel anahtar burada YOKTUR).
 * İstemci, sunucu sertifikasını yalnızca bu anahtarla doğrular; sertifikanın kendi
 * `issuer` alanına bakarak başka bir anahtarı kabul etmez.
 */
export const DEV_ROOT_CA_ISSUER = "Kripto Dev Root CA";

/** 65 baytlık ham P-256 açık anahtarı (0x04||X||Y), Base64. */
export const DEV_ROOT_CA_PUBLIC_KEY_BASE64 = "BKkUgsXB9QBS5awStO4mPTkUJtbp8cttVJ5BNJgXWw/DnYs3/S1nNxph73B1uPDekX62jLicS/EYp4niJEDz5Gc=";

/** Root CA açık anahtarının SHA-256 parmak izi (küçük harfli hex); arayüzde göstermek ve elle karşılaştırmak için. */
export const DEV_ROOT_CA_FINGERPRINT_HEX = "3fdcaddadcc168ef7e1001a729612c910cce01f9c0981e88c17155de833f7e90";
