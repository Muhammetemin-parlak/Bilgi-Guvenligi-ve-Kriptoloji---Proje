/**
 * Doğrulanmış ortak test vektörleri.
 *
 *  - `hkdf`   : docs/protocol.md Vektör 1 (HKDF-SHA256 ilkelinin bilinen yanıtı).
 *  - `aesGcm` : McGrew & Viega, "The Galois/Counter Mode of Operation (GCM)" test case 1-4
 *               (AES-128, 96 bitlik nonce); NIST SP 800-38D ile aynı yanıtlar.
 *
 * Eski AES-CBC / PKCS#7 vektörleri GCM geçişiyle birlikte kaldırıldı.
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
	/** RFC 5869 Ek A.1 (Test Case 1): HKDF-SHA256 ilkelinin bağımsız doğrulaması. */
	hkdfRfc5869: {
		ikmHex: "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b",
		saltHex: "000102030405060708090a0b0c",
		infoHex: "f0f1f2f3f4f5f6f7f8f9",
		lengthBytes: 42,
		expectedOkmHex:
			"3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865",
	},
	aesGcm: [
		{
			name: "GCM test case 1 (boş veri, boş AAD)",
			keyHex: "00000000000000000000000000000000",
			nonceHex: "000000000000000000000000",
			aadHex: "",
			plaintextHex: "",
			expectedCiphertextHex: "",
			expectedTagHex: "58e2fccefa7e3061367f1d57a4e7455a",
		},
		{
			name: "GCM test case 2 (tek sıfır bloğu)",
			keyHex: "00000000000000000000000000000000",
			nonceHex: "000000000000000000000000",
			aadHex: "",
			plaintextHex: "00000000000000000000000000000000",
			expectedCiphertextHex: "0388dace60b6a392f328c2b971b2fe78",
			expectedTagHex: "ab6e47d42cec13bdf53a67b21257bddf",
		},
		{
			name: "GCM test case 3 (64 bayt, AAD yok)",
			keyHex: "feffe9928665731c6d6a8f9467308308",
			nonceHex: "cafebabefacedbaddecaf888",
			aadHex: "",
			plaintextHex:
				"d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a72" +
				"1c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b391aafd255",
			expectedCiphertextHex:
				"42831ec2217774244b7221b784d0d49ce3aa212f2c02a4e035c17e2329aca12e" +
				"21d514b25466931c7d8f6a5aac84aa051ba30b396a0aac973d58e091473f5985",
			expectedTagHex: "4d5c2af327cd64a62cf35abd2ba6fab4",
		},
		{
			name: "GCM test case 4 (60 bayt, 20 baytlık AAD, kısmi son blok)",
			keyHex: "feffe9928665731c6d6a8f9467308308",
			nonceHex: "cafebabefacedbaddecaf888",
			aadHex: "feedfacedeadbeeffeedfacedeadbeefabaddad2",
			plaintextHex:
				"d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a72" +
				"1c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39",
			expectedCiphertextHex:
				"42831ec2217774244b7221b784d0d49ce3aa212f2c02a4e035c17e2329aca12e" +
				"21d514b25466931c7d8f6a5aac84aa051ba30b396a0aac973d58e091",
			expectedTagHex: "5bc94fbc3221a5db94fae95ae7121a47",
		},
	],
} as const;
