import {
	computeDeviceFingerprintHex,
	generateDeviceIdentity,
	signEcdsaP256Sha256,
} from "@kripto/crypto";

/**
 * Persistent per-device ECDSA P-256 client identity backed by IndexedDB.
 *
 * Key generation, ECDSA signing, and SHA-256 fingerprinting are delegated to
 * `@kripto/crypto`. Private keys are non-extractable (`extractable: false`)
 * and stored as structured-cloned `CryptoKey` handles in IndexedDB.
 */

const CLIENT_IDENTITY_DB_NAME = "kripto-identity-v1";
const CLIENT_IDENTITY_STORE_NAME = "identity";
const CLIENT_IDENTITY_RECORD_KEY = "device-identity";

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

/** SHA-256 of the raw 65-byte uncompressed P-256 public key (lowercase hex). */
export const computePublicKeyFingerprintHex = computeDeviceFingerprintHex;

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
				// In-memory fallback keeps the session usable without IndexedDB.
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
 * Clears the cached promise on failure so subsequent callers can retry.
 */
export function getClientIdentity(): Promise<ClientIdentity> {
	if (!cachedIdentity) {
		const pending = (async (): Promise<ClientIdentity> => {
			const stored = await identityStorage.load().catch(() => null);
			if (isUsableRecord(stored)) {
				try {
					const fingerprintHex = await computeDeviceFingerprintHex(
						stored.publicKeyBase64,
					);
					return toIdentity({ ...stored, fingerprintHex });
				} catch {
					// Fall through and regenerate below.
				}
			}

			const generated = await generateDeviceIdentity();
			const created: ClientIdentity = {
				publicKeyBase64: generated.publicKeyBase64,
				fingerprintHex: generated.fingerprintHex,
				privateKey: generated.privateKey as unknown as CryptoKey,
				publicKey: generated.publicKey as unknown as CryptoKey,
				createdAt: Date.now(),
			};
			await identityStorage.save({
				key: CLIENT_IDENTITY_RECORD_KEY,
				publicKeyBase64: created.publicKeyBase64,
				fingerprintHex: created.fingerprintHex,
				privateKey: created.privateKey,
				publicKey: created.publicKey,
				createdAt: created.createdAt,
			});
			return created;
		})().catch((error) => {
			if (cachedIdentity === pending) {
				cachedIdentity = null;
			}
			throw error;
		});
		cachedIdentity = pending;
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
	return signEcdsaP256Sha256(
		identity.privateKey as unknown as Parameters<typeof signEcdsaP256Sha256>[0],
		bytes,
	);
}

/** Test seam: drop the cached identity promise. */
export function resetClientIdentityForTests(): void {
	cachedIdentity = null;
}
