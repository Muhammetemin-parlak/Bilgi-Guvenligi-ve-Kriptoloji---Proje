import {
	fingerprintPublicKeyHex,
	generateEcdsaP256KeyPair,
	signEcdsaP256Sha256Base64,
	verifyEcdsaP256Sha256Base64,
} from "../signatures/ecdsa.ts";
import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";

/**
 * Cihaz kimliği ve dosya yazar imzası (Faz 3).
 *
 * Her cihaz kendi ECDSA P-256 anahtar çiftini üretir. ÖZEL ANAHTAR DIŞA AKTARILAMAZ (`extractable: false`):
 * tarayıcıda IndexedDB'ye `CryptoKey` nesnesi olarak yazılabilir (yapılandırılmış klonlama ham baytı açmaz)
 * ama bir XSS saldırısı bile anahtar baytlarını okuyamaz, yalnızca o oturumda imza isteyebilir.
 *
 * Bu modül yalnızca VERİLEN baytları imzalar/doğrular. İmzalanacak kanonik bayt dizisini
 * (`["kripto-file-v1",1,transferId,roomId,from,fileName,mimeType,sizeBytes,totalChunks,sha256]`)
 * `@kripto/protocol`'ün `buildFileAuthorshipSigningBytes` fonksiyonu üretir; böylece alan sırası tek yerde tanımlıdır.
 */

export interface DeviceIdentity {
	/** Dışa aktarılamaz özel anahtar; yalnızca imzalamak için kullanılabilir. */
	privateKey: CryptoKeyHandle;
	publicKey: CryptoKeyHandle;
	/** Ağda paylaşılan 65 baytlık ham açık anahtar, Base64. */
	publicKeyBase64: string;
	/** Açık anahtarın SHA-256 parmak izi (küçük harfli 64 karakter hex). */
	fingerprintHex: string;
}

/** Yeni bir cihaz kimliği üretir (özel anahtar `extractable: false`). */
export async function generateDeviceIdentity(): Promise<DeviceIdentity> {
	const pair = await generateEcdsaP256KeyPair({ extractablePrivateKey: false });
	return {
		privateKey: pair.privateKey,
		publicKey: pair.publicKey,
		publicKeyBase64: pair.publicKeyBase64,
		fingerprintHex: await fingerprintPublicKeyHex(pair.publicKeyRaw),
	};
}

/**
 * Dosya yazarlığı imzası üretir: `canonicalBytes` üzerinde 64 baytlık P1363 ECDSA imzası, Base64.
 * İmza, dosya adını, boyutu, parça sayısını ve SHA-256 özetini yükleyen kimliğe bağlar.
 */
export async function signFileAuthorship(
	privateKey: CryptoKeyHandle,
	canonicalBytes: Uint8Array,
): Promise<string> {
	return signEcdsaP256Sha256Base64(privateKey, canonicalBytes);
}

/**
 * Dosya yazarlığı imzasını yükleyenin açık anahtarıyla doğrular. Geçersiz her girdi için `false` döner
 * (bozuk imza, başka bir dosyanın imzası, yanlış anahtar, eğri dışı anahtar ...).
 */
export async function verifyFileAuthorship(
	uploaderPublicKeyBase64: string,
	canonicalBytes: Uint8Array,
	signatureBase64: string,
): Promise<boolean> {
	return verifyEcdsaP256Sha256Base64(uploaderPublicKeyBase64, canonicalBytes, signatureBase64);
}

/** Bir açık anahtarın (Base64) kullanıcıya gösterilecek SHA-256 parmak izini verir. */
export async function computeDeviceFingerprintHex(publicKeyBase64: string): Promise<string> {
	return fingerprintPublicKeyHex(publicKeyBase64);
}
