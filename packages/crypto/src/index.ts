export { CRYPTO_TEST_VECTORS } from "./test-vectors.ts";

export {
	AES_BLOCK_SIZE_BYTES,
	AES_IV_LENGTH_BYTES,
	AES_KEY_LENGTH_BYTES,
	HKDF_INFO_PREFIX,
} from "./common/constants.ts";

export type {
	ClientBeginResult,
	KeyExchangeMethod,
	KeyExchangeStrategy,
	ServerInitResult,
} from "./key-exchange/types.ts";

export {
	bytesToHex,
	decodeBase64,
	encodeBase64,
	randomBytes,
} from "./common/bytes.ts";

export { deriveAesKey, deriveHkdfBytes } from "./key-exchange/hkdf.ts";
export { EcdhKeyExchange } from "./key-exchange/ecdh.ts";
export { DhKeyExchange } from "./key-exchange/dh.ts";
export { RsaKeyExchange } from "./key-exchange/rsa.ts";
export { KyberKeyExchange } from "./key-exchange/kyber.ts";
export { KeyExchangeOrchestrator } from "./key-exchange/orchestrator.ts";

export { decryptBlock, encryptBlock, expandKey } from "./symmetric/aes.ts";
export {
	AesDecryptError,
	aesCbcDecrypt,
	aesCbcEncrypt,
	pkcs7Pad,
	pkcs7Unpad,
} from "./symmetric/aes-cbc.ts";
export { CipherEngine } from "./symmetric/cipher-engine.ts";
export type { AesEngineMode } from "./symmetric/cipher-engine.ts";
export {
	webCryptoAesCbcDecrypt,
	webCryptoAesCbcEncrypt,
	webCryptoSha256,
} from "./symmetric/webcrypto-aes.ts";
