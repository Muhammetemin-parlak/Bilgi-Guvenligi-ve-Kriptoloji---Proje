/**
 * ÜRETİLMİŞ DOSYA, elle düzenlemeyin: `pnpm --filter @kripto/crypto trust:generate` ile üretilir.
 *
 * Pinlenmiş geliştirme Root CA'sının AÇIK anahtarını içerir (özel anahtar burada YOKTUR).
 * İstemci, sunucu sertifikasını yalnızca bu anahtarla doğrular; sertifikanın kendi
 * `issuer` alanına bakarak başka bir anahtarı kabul etmez.
 */
export const DEV_ROOT_CA_ISSUER = "Kripto Dev Root CA";

/** 65 baytlık ham P-256 açık anahtarı (0x04||X||Y), Base64. */
export const DEV_ROOT_CA_PUBLIC_KEY_BASE64 = "BHG64QEss6xVfZ8RhSOvYAigxb8MfAH+j/OLA/igY7+o5o3ELqM7tSBrtpwJph+REUxX65Lp9YHNZon1M8w3B+8=";

/** Root CA açık anahtarının SHA-256 parmak izi (küçük harfli hex); arayüzde göstermek ve elle karşılaştırmak için. */
export const DEV_ROOT_CA_FINGERPRINT_HEX = "9ecacbd1eadcba9635735651ed6e925627e26a08a6cf4a0c9eecb499ce4c852e";
