// ---- Constants ----
export {
	AES_BLOCK_SIZE_BYTES,
	AES_GCM_NONCE_LENGTH_BYTES,
	AES_GCM_TAG_LENGTH_BYTES,
	AES_KEY_LENGTH_BYTES,
	ECDSA_P256_SIGNATURE_LENGTH_BYTES,
	HANDSHAKE_NONCE_LENGTH_BYTES,
	P256_PUBLIC_KEY_LENGTH_BYTES,
} from "./common/constants.ts";

// ---- Encoding & Byte Primitives ----
export {
	bytesToHex,
	concatBytes,
	constantTimeEqual,
	decodeBase64,
	encodeBase64,
	randomBytes,
} from "./common/bytes.ts";

// ---- Symmetric Encryption (AES-128-GCM) ----
export { decryptBlock, encryptBlock, expandKey } from "./symmetric/aes.ts";
export { aesGcmDecrypt, aesGcmEncrypt } from "./symmetric/aes-gcm.ts";
export { AesDecryptError } from "./symmetric/errors.ts";
export { CipherEngine } from "./symmetric/cipher-engine.ts";
export type { AesEngineMode } from "./symmetric/cipher-engine.ts";
export {
	webCryptoAesGcmDecrypt,
	webCryptoAesGcmEncrypt,
	webCryptoSha256,
} from "./symmetric/webcrypto-aes.ts";

// ---- Key Exchange & HKDF ----
export type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./key-exchange/types.ts";
export {
	deriveAesKey,
	deriveHkdfBytes,
	SESSION_KEY_SALT_LENGTH_BYTES,
} from "./key-exchange/hkdf.ts";
export { EcdhKeyExchange } from "./key-exchange/ecdh.ts";
export { DhKeyExchange } from "./key-exchange/dh.ts";
export { RsaKeyExchange } from "./key-exchange/rsa.ts";
export { KyberKeyExchange } from "./key-exchange/kyber.ts";
export { KeyExchangeOrchestrator } from "./key-exchange/orchestrator.ts";

// ---- Digital Signatures (ECDSA P-256 + SHA-256) ----
export {
	InvalidCertificateError,
	InvalidPayloadError,
	InvalidSignatureError,
} from "./signatures/errors.ts";
export type {
	EcdsaP256KeyPair,
	EcdsaP256PrivateKeyJwk,
} from "./signatures/ecdsa.ts";
export {
	assertEcdsaP256Sha256Base64,
	ecdsaP256PublicKeyRawFromJwk,
	exportEcdsaP256PrivateKeyJwk,
	exportEcdsaP256PublicKeyRaw,
	fingerprintPublicKeyHex,
	generateEcdsaP256KeyPair,
	importEcdsaP256PrivateKeyJwk,
	importEcdsaP256PublicKey,
	parseP256PublicKeyBase64,
	signEcdsaP256Sha256,
	signEcdsaP256Sha256Base64,
	verifyEcdsaP256Sha256,
	verifyEcdsaP256Sha256Base64,
} from "./signatures/ecdsa.ts";

// ---- Certificates & Pinned Trust Anchor ----
export type {
	CanonicalCertificate,
	CertificateBody,
	CertificateRole,
	VerifiedCertificate,
	VerifyCertificateOptions,
} from "./certificates/certificate.ts";
export {
	buildCanonicalCertificateBytes,
	buildCanonicalCertificateString,
	CERTIFICATE_SIGNING_DOMAIN,
	CERTIFICATE_VERSION,
	DEFAULT_CLOCK_SKEW_TOLERANCE_MS,
	signCanonicalCertificate,
	verifyCanonicalCertificate,
} from "./certificates/certificate.ts";
export {
	DEV_ROOT_CA_FINGERPRINT_HEX,
	DEV_ROOT_CA_ISSUER,
	DEV_ROOT_CA_PUBLIC_KEY_BASE64,
} from "./certificates/dev-trust-anchor.ts";

// ---- Device Identity & File Authorship ----
export type { DeviceIdentity } from "./identity/device-identity.ts";
export {
	computeDeviceFingerprintHex,
	generateDeviceIdentity,
	signFileAuthorship,
	verifyFileAuthorship,
} from "./identity/device-identity.ts";

// ---- Test Vectors ----
export { CRYPTO_TEST_VECTORS } from "./test-vectors.ts";
