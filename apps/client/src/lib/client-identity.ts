import { base64ToBytes, bytesToBase64 } from "./encoding.ts";

/**
 * Persistent per-device ECDSA P-256 client identity.
 *
 * The private key is generated non-extractable (`extractable: false`) and the
 * resulting `CryptoKey` object is stored in IndexedDB via structured clone.
 * The raw secret bytes never leave the browser key store: there is no JWK
 * export path and nothing secret is kept in `localStorage`. The public key
 * (65-byte uncompressed SEC1 point) is extractable and published through
 * `session.profile.publicKeyBase64`.
 *
 * Limitation: clearing site data deletes the identity and a fresh
 * fingerprint is generated on next load. An XSS payload still cannot export
 * the key bytes, but it can ask the page to sign while the page is open.
 */

export const CLIENT_IDENTITY_DB_NAME = "kripto-identity-v1";
export const CLIENT_IDENTITY_STORE_NAME = "identity";
export const CLIENT_IDENTITY_RECORD_KEY = "device-identity";

export interface ClientIdentity {
	publicKeyBase64: string;
	fingerprintHex: string;
	privateKey: CryptoKey;
	publicKey: CryptoKey;
	createdAt: number;
}

interface StoredIdentityRecord {
	key: string;
	publicKeyBase64: string;
	fingerprintHex: string;
	privateKey: CryptoKey;
	publicKey: CryptoKey;
	createdAt: number;
}

export interface ClientIdentityStorage {
	load(): Promise<StoredIdentityRecord | null>;
	save(record: StoredIdentityRecord): Promise<void>;
	clear(): Promise<void>;
}

function getSubtle(): SubtleCrypto {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) {
		throw new Error(
			"Tarayıcıda WebCrypto kullanılamıyor; cihaz kimliği oluşturulamıyor.",
		);
	}
	return subtle;
}

function bytesToHexLower(bytes: Uint8Array): string {
	let hex = "";
	for (const byte of bytes) {
		hex += byte.toString(16).padStart(2, "0");
	}
	return hex;
}

/** SHA-256 of the raw 65-byte uncompressed public key, lowercase hex. */
export async function computePublicKeyFingerprintHex(
	publicKeyBase64: string,
): Promise<string> {
	const raw = base64ToBytes(publicKeyBase64);
	if (raw.byteLength !== 65 || raw[0] !== 0x04) {
		throw new Error(
			"Parmak izi için 65 baytlık P-256 açık anahtarı gereklidir.",
		);
	}
	const digest = await getSubtle().digest("SHA-256", raw as BufferSource);
	return bytesToHexLower(new Uint8Array(digest));
}

async function createIdentityKeyPair(): Promise<ClientIdentity> {
	const subtle = getSubtle();
	const keyPair = (await subtle.generateKey(
		{ name: "ECDSA", namedCurve: "P-256" },
		false,
		["sign", "verify"],
	)) as CryptoKeyPair;
	const rawPublic = new Uint8Array(
		await subtle.exportKey("raw", keyPair.publicKey),
	);
	if (rawPublic.byteLength !== 65 || rawPublic[0] !== 0x04) {
		throw new Error("Cihaz açık anahtarı beklenmeyen biçimde üretildi.");
	}
	const publicKeyBase64 = bytesToBase64(rawPublic);
	return {
		publicKeyBase64,
		fingerprintHex: bytesToHexLower(
			new Uint8Array(await subtle.digest("SHA-256", rawPublic as BufferSource)),
		),
		privateKey: keyPair.privateKey,
		publicKey: keyPair.publicKey,
		createdAt: Date.now(),
	};
}

/** Default IndexedDB-backed storage. Falls back to in-memory when unavailable. */
export function createIndexedDbIdentityStorage(
	indexedDBFactory: IDBFactory | undefined = globalThis.indexedDB,
): ClientIdentityStorage {
	let memoryRecord: StoredIdentityRecord | null = null;

	const openDb = (): Promise<IDBDatabase> =>
		new Promise((resolve, reject) => {
			if (!indexedDBFactory) {
				reject(new Error("IndexedDB kullanılamıyor."));
				return;
			}
			const request = indexedDBFactory.open(CLIENT_IDENTITY_DB_NAME, 1);
			request.onupgradeneeded = () => {
				const db = request.result;
				if (!db.objectStoreNames.contains(CLIENT_IDENTITY_STORE_NAME)) {
					db.createObjectStore(CLIENT_IDENTITY_STORE_NAME, { keyPath: "key" });
				}
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () =>
				reject(request.error ?? new Error("IndexedDB açılamadı."));
		});

	return {
		async load(): Promise<StoredIdentityRecord | null> {
			if (!indexedDBFactory) {
				return memoryRecord;
			}
			try {
				const db = await openDb();
				try {
					return await new Promise<StoredIdentityRecord | null>(
						(resolve, reject) => {
							const tx = db.transaction(CLIENT_IDENTITY_STORE_NAME, "readonly");
							const request = tx
								.objectStore(CLIENT_IDENTITY_STORE_NAME)
								.get(CLIENT_IDENTITY_RECORD_KEY);
							request.onsuccess = () =>
								resolve(
									(request.result as StoredIdentityRecord | undefined) ?? null,
								);
							request.onerror = () =>
								reject(request.error ?? new Error("Kimlik kaydı okunamadı."));
						},
					);
				} finally {
					db.close();
				}
			} catch {
				return memoryRecord;
			}
		},
		async save(record: StoredIdentityRecord): Promise<void> {
			memoryRecord = record;
			if (!indexedDBFactory) {
				return;
			}
			try {
				const db = await openDb();
				try {
					await new Promise<void>((resolve, reject) => {
						const tx = db.transaction(CLIENT_IDENTITY_STORE_NAME, "readwrite");
						tx.objectStore(CLIENT_IDENTITY_STORE_NAME).put(record);
						tx.oncomplete = () => resolve();
						tx.onerror = () =>
							reject(tx.error ?? new Error("Kimlik kaydı yazılamadı."));
					});
				} finally {
					db.close();
				}
			} catch {
				// In-memory fallback keeps the session usable; identity will not
				// survive a reload in environments without IndexedDB.
			}
		},
		async clear(): Promise<void> {
			memoryRecord = null;
			if (!indexedDBFactory) {
				return;
			}
			try {
				const db = await openDb();
				try {
					await new Promise<void>((resolve, reject) => {
						const tx = db.transaction(CLIENT_IDENTITY_STORE_NAME, "readwrite");
						tx.objectStore(CLIENT_IDENTITY_STORE_NAME).delete(
							CLIENT_IDENTITY_RECORD_KEY,
						);
						tx.oncomplete = () => resolve();
						tx.onerror = () =>
							reject(tx.error ?? new Error("Kimlik kaydı silinemedi."));
					});
				} finally {
					db.close();
				}
			} catch {
				// Best effort only.
			}
		},
	};
}

let identityStorage: ClientIdentityStorage = createIndexedDbIdentityStorage();
let cachedIdentity: Promise<ClientIdentity> | null = null;

/** Test seam: replace the backing store (e.g. in-memory) outside browsers. */
export function setClientIdentityStorage(storage: ClientIdentityStorage): void {
	identityStorage = storage;
	cachedIdentity = null;
}

function toIdentity(record: StoredIdentityRecord): ClientIdentity {
	return {
		publicKeyBase64: record.publicKeyBase64,
		fingerprintHex: record.fingerprintHex,
		privateKey: record.privateKey,
		publicKey: record.publicKey,
		createdAt: record.createdAt,
	};
}

function isUsableRecord(
	record: StoredIdentityRecord | null,
): record is StoredIdentityRecord {
	return (
		record !== null &&
		typeof record.publicKeyBase64 === "string" &&
		record.publicKeyBase64.length > 0 &&
		typeof record.fingerprintHex === "string" &&
		record.privateKey !== undefined &&
		record.publicKey !== undefined
	);
}

/**
 * Loads the persistent device identity, creating and storing a fresh
 * non-extractable key pair on first use (or when stored data is missing).
 */
export function getClientIdentity(): Promise<ClientIdentity> {
	if (!cachedIdentity) {
		cachedIdentity = (async () => {
			const stored = await identityStorage.load().catch(() => null);
			if (isUsableRecord(stored)) {
				// Re-derive the fingerprint defensively in case stored metadata drifted.
				try {
					const fingerprintHex = await computePublicKeyFingerprintHex(
						stored.publicKeyBase64,
					);
					return toIdentity({ ...stored, fingerprintHex });
				} catch {
					// Fall through and regenerate below.
				}
			}
			const created = await createIdentityKeyPair();
			await identityStorage.save({
				key: CLIENT_IDENTITY_RECORD_KEY,
				publicKeyBase64: created.publicKeyBase64,
				fingerprintHex: created.fingerprintHex,
				privateKey: created.privateKey,
				publicKey: created.publicKey,
				createdAt: created.createdAt,
			});
			return created;
		})();
	}
	return cachedIdentity;
}

export async function getClientPublicKeyBase64(): Promise<string> {
	return (await getClientIdentity()).publicKeyBase64;
}

export async function getClientFingerprintHex(): Promise<string> {
	return (await getClientIdentity()).fingerprintHex;
}

/** Signs bytes with the device private key (64-byte IEEE P1363 `r || s`). */
export async function signWithClientIdentity(
	bytes: Uint8Array,
): Promise<Uint8Array> {
	const identity = await getClientIdentity();
	const signature = await getSubtle().sign(
		{ name: "ECDSA", hash: "SHA-256" },
		identity.privateKey,
		bytes as BufferSource,
	);
	return new Uint8Array(signature);
}

/** Test seam: drop the cached identity promise. */
export function resetClientIdentityForTests(): void {
	cachedIdentity = null;
}
