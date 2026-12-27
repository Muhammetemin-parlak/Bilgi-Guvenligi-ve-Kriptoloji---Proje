export const AES_KEY_LENGTH_BYTES = 16;
/** AES blok boyutu (GCM'de CTR sayaç bloğu ve GHASH bloğu da 16 bayttır). */
export const AES_BLOCK_SIZE_BYTES = 16;

/** AES-128-GCM: her şifrelemede CSPRNG ile üretilen 12 baytlık nonce (NIST SP 800-38D önerilen boyut). */
export const AES_GCM_NONCE_LENGTH_BYTES = 12;
/** AES-128-GCM kimlik doğrulama etiketi (tag), şifreli verinin sonuna eklenir. */
export const AES_GCM_TAG_LENGTH_BYTES = 16;

/** El sıkışma nonce'ları (clientNonce / serverNonce) tam 32 bayttır; GCM nonce'u ile KARIŞTIRILMAMALIDIR. */
export const HANDSHAKE_NONCE_LENGTH_BYTES = 32;

/** NIST P-256 sıkıştırılmamış SEC1 noktası: 0x04 || X (32 B) || Y (32 B). */
export const P256_PUBLIC_KEY_LENGTH_BYTES = 65;
/** ECDSA P-256 imzası, IEEE P1363 biçimi: r (32 B) || s (32 B). */
export const ECDSA_P256_SIGNATURE_LENGTH_BYTES = 64;
