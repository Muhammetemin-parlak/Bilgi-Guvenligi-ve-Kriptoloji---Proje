/**
 * docs/protocol.md içindeki doğrulanmış ortak test vektörleri.
 * Rol 2 (Anahtar Dağıtımı & Manuel AES) geliştirmelerinde doğrulama için kullanılır.
 */
export const CRYPTO_TEST_VECTORS = {
	hkdf: {
		ikmHex:
			"000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f",
		saltUtf8: "client-1",
		infoUtf8: "secure-chat-v1:ECDH",
		keyLengthBytes: 16,
		expectedKeyHex: "02302f3a7aba80a0d2c164a0dccadd16",
		expectedKeyBase64: "AjAvOnq6gKDSwWSg3MrdFg==",
	},
	aesNormalPadding: {
		keyHex: "02302f3a7aba80a0d2c164a0dccadd16",
		ivHex: "00112233445566778899aabbccddeeff",
		plaintextUtf8: "Merhaba Dunya",
		expectedCiphertextHex: "0594329e575bd4e85eaf5d28de10767b",
		expectedCiphertextBase64: "BZQynldb1Oher10o3hB2ew==",
	},
	aesExactBlockPadding: {
		keyHex: "02302f3a7aba80a0d2c164a0dccadd16",
		ivHex: "00112233445566778899aabbccddeeff",
		plaintextUtf8: "0123456789abcdef",
		expectedCiphertextHex:
			"c3d69ea7803b08db71331ba32a9caed06955a0a1391794ddcabe62fde207fd30",
		expectedCiphertextBase64:
			"w9aep4A7CNtxMxujKpyu0GlVoKE5F5Tdyr5i/eIH/TA=",
	},
} as const;
