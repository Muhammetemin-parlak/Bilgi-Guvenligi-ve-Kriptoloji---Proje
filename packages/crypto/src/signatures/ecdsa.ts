import { InvalidPayloadError, InvalidSignatureError } from "./errors.ts";
import {
	bytesToHex,
	decodeBase64,
	encodeBase64,
	getSubtleCrypto,
	toBufferSource,
} from "../common/bytes.ts";
import {
	ECDSA_P256_SIGNATURE_LENGTH_BYTES,
	P256_PUBLIC_KEY_LENGTH_BYTES,
} from "../common/constants.ts";
import type { CryptoKeyHandle } from "../common/webcrypto-types.ts";

/**
 * ECDSA P-256 + SHA-256 (FIPS 186-5), yalnızca WebCrypto üzerinden: tarayıcıda ve Node'da aynı çalışır.
 *
 * Ağdaki biçimler (docs/protocol.md ile aynı):
 *   - Açık anahtar : 65 bayt, sıkıştırılmamış SEC1 noktası `0x04 || X (32 B) || Y (32 B)`.
 *   - İmza         : 64 bayt, IEEE P1363 `r (32 B) || s (32 B)` (DER DEĞİL).
 * WebCrypto ECDSA imzayı zaten P1363 biçiminde ürettiği için dönüştürme gerekmez.
 */

const KEY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" } as const;

/** WebCrypto JWK'sinin bu paketin kullandığı alt kümesi (DOM tiplerine bağımlı olmamak için). */
export interface EcdsaP256PrivateKeyJwk {
	kty: "EC";
	crv: "P-256";
	/** Açık nokta X koordinatı, Base64url. */
	x: string;
	/** Açık nokta Y koordinatı, Base64url. */
	y: string;
	/** GİZLİ skaler, Base64url. Bu değer asla Git'e, loga veya ağa girmemelidir. */
	d: string;
	ext?: boolean;
	key_ops?: string[];
	[member: string]: unknown;
}

export interface EcdsaP256KeyPair {
	privateKey: CryptoKeyHandle;
	publicKey: CryptoKeyHandle;
	/** 65 baytlık ham açık anahtar. */
	publicKeyRaw: Uint8Array;
	publicKeyBase64: string;
}

function assertP256PublicKeyBytes(raw: Uint8Array): void {
	if (raw.length !== P256_PUBLIC_KEY_LENGTH_BYTES || raw[0] !== 0x04) {
		throw new InvalidPayloadError(
			`P-256 açık anahtarı ${P256_PUBLIC_KEY_LENGTH_BYTES} baytlık sıkıştırılmamış nokta (0x04||X||Y) olmalı`,
		);
	}
}

/** Base64 açık anahtarı çözer ve biçimini denetler (eğri üzerinde olup olmadığı içe aktarmada denetlenir). */
export function parseP256PublicKeyBase64(publicKeyBase64: string): Uint8Array {
	let raw: Uint8Array;
	try {
		raw = decodeBase64(publicKeyBase64);
	} catch (cause) {
		throw new InvalidPayloadError("Açık anahtar geçerli bir Base64 değil", { cause });
	}
	assertP256PublicKeyBytes(raw);
	return raw;
}

function base64UrlToBytes(value: string): Uint8Array {
	const padded = value.replace(/-/g, "+").replace(/_/g, "/");
	return decodeBase64(padded + "=".repeat((4 - (padded.length % 4)) % 4));
}

/**
 * ECDSA P-256 anahtar çifti üretir.
 *
 * `extractablePrivateKey` varsayılan olarak `false`'tur: özel anahtar JavaScript'e HİÇBİR ZAMAN ham bayt olarak
 * çıkarılamaz (`exportKey` reddedilir); yalnızca imzalamada kullanılabilir. Açık anahtar WebCrypto kuralı gereği
 * her zaman dışa aktarılabilir. Sadece geliştirme anahtarı üreten `trust:generate` betiği `true` verir.
 */
export async function generateEcdsaP256KeyPair(
	options: { extractablePrivateKey?: boolean } = {},
): Promise<EcdsaP256KeyPair> {
	const pair = await getSubtleCrypto().generateKey(
		KEY_ALGORITHM,
		options.extractablePrivateKey === true,
		["sign", "verify"],
	);
	const publicKeyRaw = await exportEcdsaP256PublicKeyRaw(pair.publicKey);
	return {
		privateKey: pair.privateKey,
		publicKey: pair.publicKey,
		publicKeyRaw,
		publicKeyBase64: encodeBase64(publicKeyRaw),
	};
}

/** Açık anahtarı 65 baytlık ham biçime (0x04||X||Y) aktarır. */
export async function exportEcdsaP256PublicKeyRaw(publicKey: CryptoKeyHandle): Promise<Uint8Array> {
	const raw = new Uint8Array(await getSubtleCrypto().exportKey("raw", publicKey));
	assertP256PublicKeyBytes(raw);
	return raw;
}

/** 65 baytlık ham açık anahtarı yalnızca doğrulama için içe aktarır; eğri dışı noktayı reddeder. */
export async function importEcdsaP256PublicKey(raw: Uint8Array): Promise<CryptoKeyHandle> {
	assertP256PublicKeyBytes(raw);
	try {
		return await getSubtleCrypto().importKey("raw", toBufferSource(raw), KEY_ALGORITHM, true, ["verify"]);
	} catch (cause) {
		throw new InvalidPayloadError("Açık anahtar P-256 eğrisi üzerinde geçerli bir nokta değil", { cause });
	}
}

/** Özel anahtarı JWK olarak dışa aktarır. Yalnızca `extractablePrivateKey: true` ile üretilmiş anahtarlarda çalışır. */
export async function exportEcdsaP256PrivateKeyJwk(
	privateKey: CryptoKeyHandle,
): Promise<EcdsaP256PrivateKeyJwk> {
	const jwk = (await getSubtleCrypto().exportKey("jwk", privateKey)) as unknown as EcdsaP256PrivateKeyJwk;
	if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.d !== "string") {
		throw new InvalidPayloadError("Dışa aktarılan anahtar bir P-256 özel anahtarı değil");
	}
	return jwk;
}

/** JWK'dan özel anahtarı içe aktarır (varsayılan: dışa aktarılamaz). */
export async function importEcdsaP256PrivateKeyJwk(
	jwk: EcdsaP256PrivateKeyJwk,
	options: { extractable?: boolean } = {},
): Promise<CryptoKeyHandle> {
	if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.d !== "string") {
		throw new InvalidPayloadError("JWK bir P-256 özel anahtarı (kty=EC, crv=P-256, d) olmalı");
	}
	try {
		return await getSubtleCrypto().importKey(
			"jwk",
			{ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
			KEY_ALGORITHM,
			options.extractable === true,
			["sign"],
		);
	} catch (cause) {
		throw new InvalidPayloadError("Özel anahtar JWK'sı içe aktarılamadı (bozuk ya da eğri dışı)", { cause });
	}
}

/**
 * Özel anahtar JWK'sının içindeki açık noktayı 65 baytlık ham açık anahtara çevirir.
 * Sunucu başlarken "dosyadaki özel anahtar, sertifikadaki açık anahtarla eşleşiyor mu?" denetimi için kullanılır.
 */
export function ecdsaP256PublicKeyRawFromJwk(jwk: EcdsaP256PrivateKeyJwk): Uint8Array {
	let x: Uint8Array;
	let y: Uint8Array;
	try {
		x = base64UrlToBytes(jwk.x);
		y = base64UrlToBytes(jwk.y);
	} catch (cause) {
		throw new InvalidPayloadError("JWK koordinatları geçerli Base64url değil", { cause });
	}
	if (x.length !== 32 || y.length !== 32) {
		throw new InvalidPayloadError("JWK koordinatları tam 32 bayt olmalı");
	}
	const raw = new Uint8Array(P256_PUBLIC_KEY_LENGTH_BYTES);
	raw[0] = 0x04;
	raw.set(x, 1);
	raw.set(y, 33);
	return raw;
}

/** Veriyi imzalar; 64 baytlık P1363 imzası (r||s) döner. */
export async function signEcdsaP256Sha256(
	privateKey: CryptoKeyHandle,
	data: Uint8Array,
): Promise<Uint8Array> {
	const signature = new Uint8Array(
		await getSubtleCrypto().sign(SIGN_ALGORITHM, privateKey, toBufferSource(data)),
	);
	if (signature.length !== ECDSA_P256_SIGNATURE_LENGTH_BYTES) {
		throw new InvalidSignatureError("Üretilen ECDSA imzası 64 baytlık P1363 biçiminde değil");
	}
	return signature;
}

/** `signEcdsaP256Sha256` ile aynı, çıktı Base64. */
export async function signEcdsaP256Sha256Base64(
	privateKey: CryptoKeyHandle,
	data: Uint8Array,
): Promise<string> {
	return encodeBase64(await signEcdsaP256Sha256(privateKey, data));
}

/**
 * İmzayı doğrular. Geçersiz her girdi (bozuk imza, yanlış uzunluk, eğri dışı anahtar) için `false` döner;
 * hiçbir zaman istisna fırlatmaz ("fail closed": çağıran bir `catch`'i unutsa bile imza kabul edilmez).
 */
export async function verifyEcdsaP256Sha256(
	publicKeyRaw: Uint8Array,
	data: Uint8Array,
	signature: Uint8Array,
): Promise<boolean> {
	try {
		if (signature.length !== ECDSA_P256_SIGNATURE_LENGTH_BYTES) {
			return false;
		}
		const key = await importEcdsaP256PublicKey(publicKeyRaw);
		return await getSubtleCrypto().verify(
			SIGN_ALGORITHM,
			key,
			toBufferSource(signature),
			toBufferSource(data),
		);
	} catch {
		return false;
	}
}

/** Base64 açık anahtar ve Base64 imza ile doğrulama; istemcinin ve sunucunun kullandığı biçim. */
export async function verifyEcdsaP256Sha256Base64(
	publicKeyBase64: string,
	data: Uint8Array,
	signatureBase64: string,
): Promise<boolean> {
	try {
		return await verifyEcdsaP256Sha256(
			parseP256PublicKeyBase64(publicKeyBase64),
			data,
			decodeBase64(signatureBase64),
		);
	} catch {
		return false;
	}
}

/** İmza geçersizse `InvalidSignatureError` (INVALID_SIGNATURE) fırlatan sürüm. */
export async function assertEcdsaP256Sha256Base64(
	publicKeyBase64: string,
	data: Uint8Array,
	signatureBase64: string,
): Promise<void> {
	if (!(await verifyEcdsaP256Sha256Base64(publicKeyBase64, data, signatureBase64))) {
		throw new InvalidSignatureError("ECDSA imzası doğrulanamadı");
	}
}

/**
 * Açık anahtarın parmak izi: 65 baytlık ham anahtarın SHA-256 özeti, küçük harfli 64 karakter hex.
 * Kullanıcının iki cihazda gözle karşılaştırabileceği kısa kimliktir.
 */
export async function fingerprintPublicKeyHex(publicKey: Uint8Array | string): Promise<string> {
	let raw: Uint8Array;
	if (typeof publicKey === "string") {
		raw = parseP256PublicKeyBase64(publicKey);
	} else {
		assertP256PublicKeyBytes(publicKey);
		raw = publicKey;
	}
	const digest = await getSubtleCrypto().digest("SHA-256", toBufferSource(raw));
	return bytesToHex(new Uint8Array(digest));
}
