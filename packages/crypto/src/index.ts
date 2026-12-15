export { CRYPTO_TEST_VECTORS } from "./test-vectors.ts";
export {
	AES_BLOCK_SIZE_BYTES,
	AES_IV_LENGTH_BYTES,
	AES_KEY_LENGTH_BYTES,
	HKDF_INFO_PREFIX,
} from "./constants.ts";
export type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./types.ts";
export { bytesToHex } from "./bytes.ts";
export { deriveAesKey, deriveHkdfBytes } from "./hkdf.ts";
export { EcdhKeyExchange } from "./ecdh.ts";
export { DhKeyExchange } from "./dh.ts";
export { RsaKeyExchange } from "./rsa.ts";
export { KyberKeyExchange } from "./kyber.ts";
export { KeyExchangeOrchestrator } from "./orchestrator.ts";
export { decryptBlock, encryptBlock, expandKey } from "./aes.ts";
export { AesDecryptError, aesCbcDecrypt, aesCbcEncrypt, pkcs7Pad, pkcs7Unpad } from "./aes-cbc.ts";
export { CipherEngine } from "./cipher-engine.ts";
export type { AesEngineMode } from "./cipher-engine.ts";
export {
	webCryptoAesCbcDecrypt,
	webCryptoAesCbcEncrypt,
	webCryptoSha256,
} from "./webcrypto-aes.ts";
export { benchmarkMethod, formatMarkdownTable, measureOnce, runBenchmark } from "./benchmark.ts";
export type { BenchmarkResult, BenchmarkSample, BenchmarkStats } from "./benchmark.ts";

export interface CipherResult {
	ciphertext: Uint8Array;
	iv: Uint8Array;
}

// Sıradaki işler (Rol 2):
// - Kütüphanesiz Manuel AES-128-CBC + PKCS#7 ve hazır AES sarmalayıcısı (CipherEngine)
