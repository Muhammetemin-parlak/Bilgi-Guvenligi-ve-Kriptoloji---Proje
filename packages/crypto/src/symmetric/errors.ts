/**
 * AES-GCM çözme başarısız olduğunda fırlatılır (protokol hata kodu: DECRYPT_FAILED).
 * Bozuk etiket, yanlış anahtar/nonce, uyumsuz AAD ve geçersiz uzunluk aynı hatayı verir;
 * hata mesajı hiçbir düz metin ya da ara değer içermez.
 */
export class AesDecryptError extends Error {
	readonly code = "DECRYPT_FAILED" as const;

	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "AesDecryptError";
	}
}
