/**
 * İmza ve sertifika katmanının hata sınıfları. `code` alanı protokoldeki hata kodlarıyla birebir aynıdır;
 * böylece sunucu ve istemci hatayı kod üzerinden eşleyebilir. Mesajlar hiçbir gizli değer içermez.
 */

/** Bir imza doğrulanamadığında fırlatılır (protokol hata kodu: INVALID_SIGNATURE). */
export class InvalidSignatureError extends Error {
	readonly code = "INVALID_SIGNATURE" as const;

	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "InvalidSignatureError";
	}
}

/** Sertifika yapısı, süresi, vereni, rolü veya imzası geçersiz olduğunda fırlatılır (INVALID_CERT). */
export class InvalidCertificateError extends Error {
	readonly code = "INVALID_CERT" as const;

	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "InvalidCertificateError";
	}
}

/** Açık anahtar, imza veya Base64 gibi bir yük biçimsel olarak geçersiz olduğunda fırlatılır (INVALID_PAYLOAD). */
export class InvalidPayloadError extends Error {
	readonly code = "INVALID_PAYLOAD" as const;

	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "InvalidPayloadError";
	}
}
