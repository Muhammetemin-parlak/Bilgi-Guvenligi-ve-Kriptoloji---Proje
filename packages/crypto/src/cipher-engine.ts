import { AesDecryptError, aesCbcDecrypt, aesCbcEncrypt } from "./aes-cbc.ts";
import { AES_IV_LENGTH_BYTES, AES_KEY_LENGTH_BYTES } from "./constants.ts";
import { webCryptoAesCbcDecrypt, webCryptoAesCbcEncrypt, webCryptoSha256 } from "./webcrypto-aes.ts";

/** docs/protocol.md 3.1: istemci/sunucu içinde seçilebilen AES motorları. */
export type AesEngineMode = "MANUAL" | "LIBRARY";

type NodeCrypto = typeof import("node:crypto");

/**
 * Node.js'in yerleşik `crypto` modülünü EŞZAMANLI olarak getirir.
 *
 * `import "node:crypto"` yazmıyoruz: o zaman bu paketi içe aktaran tarayıcı (Vite)
 * derlemesi bozulurdu. `process.getBuiltinModule` ise sadece Node'da vardır; tarayıcıda
 * kod yalnızca LIBRARY modu / sha256 çağrıldığında hata verir, import sırasında değil.
 */
function getNodeCrypto(): NodeCrypto {
	const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process;
	const mod = proc?.getBuiltinModule?.("node:crypto");
	if (mod === undefined || mod === null) {
		throw new Error(
			"Bu işlem Node.js'in yerleşik crypto modülünü gerektirir (tarayıcıda MANUAL mod kullanın)",
		);
	}
	return mod as NodeCrypto;
}

function assertLength(data: Uint8Array, length: number, name: string): void {
	if (data.length !== length) {
		throw new Error(`${name} tam ${length} bayt olmalı (gelen: ${data.length})`);
	}
}

/**
 * Simetrik şifreleme motoru (diyagramdaki `CipherEngine`).
 *
 * İki arka uç sunar ve aynı arayüz arkasında değiştirilebilir:
 *  - MANUAL : bu projede kütüphanesiz yazdığımız AES-128-CBC (aes-cbc.ts)
 *  - LIBRARY: Node.js yerleşik `crypto` AES-128-CBC
 * İkisi de aynı anahtar/IV/PKCS#7 ile bit bit aynı çıktıyı üretir.
 */
export class CipherEngine {
	private mode: AesEngineMode;

	constructor(mode: AesEngineMode = "MANUAL") {
		this.mode = mode;
	}

	getMode(): AesEngineMode {
		return this.mode;
	}

	setMode(mode: AesEngineMode): void {
		this.mode = mode;
	}

	/** Kriptografik rastgele 16 baytlık IV. Her mesaj ve her dosya parçası için yenisi üretilmelidir. */
	generateIv(): Uint8Array {
		const iv = new Uint8Array(AES_IV_LENGTH_BYTES);
		globalThis.crypto.getRandomValues(iv);
		return iv;
	}

	encrypt(plain: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
		assertLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
		assertLength(iv, AES_IV_LENGTH_BYTES, "IV");

		if (this.mode === "MANUAL") {
			return aesCbcEncrypt(plain, key, iv);
		}
		const nodeCrypto = getNodeCrypto();
		const cipher = nodeCrypto.createCipheriv("aes-128-cbc", key, iv);
		return new Uint8Array(Buffer.concat([cipher.update(plain), cipher.final()]));
	}

	/** Çözme başarısız olursa (bozuk veri, yanlış anahtar, geçersiz dolgu) AesDecryptError fırlatır. */
	decrypt(cipher: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
		assertLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
		assertLength(iv, AES_IV_LENGTH_BYTES, "IV");

		if (this.mode === "MANUAL") {
			return aesCbcDecrypt(cipher, key, iv);
		}
		try {
			const nodeCrypto = getNodeCrypto();
			const decipher = nodeCrypto.createDecipheriv("aes-128-cbc", key, iv);
			return new Uint8Array(Buffer.concat([decipher.update(cipher), decipher.final()]));
		} catch (error) {
			// İki motor da aynı hatayı versin: protokoldeki DECRYPT_FAILED.
			throw new AesDecryptError(error instanceof Error ? error.message : "AES çözme başarısız");
		}
	}

	/** SHA-256 özeti (küçük harfli hex). Dosya bütünlüğü (file.end doğrulaması) için kullanılır. */
	sha256(data: Uint8Array): string {
		return getNodeCrypto().createHash("sha256").update(data).digest("hex");
	}

	/** Browser-safe async AES-128-CBC encryption supporting both MANUAL and LIBRARY (WebCrypto) engines. */
	async encryptAsync(plain: Uint8Array, key: Uint8Array, iv: Uint8Array): Promise<Uint8Array> {
		assertLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
		assertLength(iv, AES_IV_LENGTH_BYTES, "IV");

		if (this.mode === "MANUAL") {
			return aesCbcEncrypt(plain, key, iv);
		}
		return webCryptoAesCbcEncrypt(plain, key, iv);
	}

	/** Browser-safe async AES-128-CBC decryption; throws `AesDecryptError` on failure. */
	async decryptAsync(cipher: Uint8Array, key: Uint8Array, iv: Uint8Array): Promise<Uint8Array> {
		assertLength(key, AES_KEY_LENGTH_BYTES, "AES-128 anahtarı");
		assertLength(iv, AES_IV_LENGTH_BYTES, "IV");

		if (this.mode === "MANUAL") {
			return aesCbcDecrypt(cipher, key, iv);
		}
		return webCryptoAesCbcDecrypt(cipher, key, iv);
	}

	/** Browser-safe async SHA-256 digest (lowercase hex) via WebCrypto. */
	async sha256Async(data: Uint8Array): Promise<string> {
		return webCryptoSha256(data);
	}
}
