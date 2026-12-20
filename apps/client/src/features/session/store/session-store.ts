import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	type SecurityMode,
} from "@kripto/protocol";
import { Store } from "@tanstack/react-store";
import {
	assertBrowserCryptoSupport,
	checkBrowserCryptoCapabilities,
} from "@/lib/browser-capabilities";
import {
	getClientFingerprintHex,
	getClientIdentity,
	getClientPublicKeyBase64,
} from "@/lib/client-identity";
import { getRelayAdapter, isRelayConnected, syncRelay } from "@/transport";
import type { ServerTrustInfo } from "@/transport/crypto-bridge";
import type { HandshakeMetrics, SessionStatus } from "@/types/domain";
import {
	readSetupComplete,
	writeSetupComplete,
} from "../lib/setup-preferences";

const CLIENT_ID_STORAGE_KEY = "kripto:client-id";
const SESSION_PREFS_STORAGE_KEY = "kripto:session-prefs:v1";
const TAB_SESSION_PREFS_STORAGE_KEY = "kripto:tab-session-prefs:v1";

interface PersistedSessionPrefs {
	displayName: string;
	avatarUrl: string;
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
}

function createFallbackClientId(): string {
	if (
		typeof crypto !== "undefined" &&
		typeof crypto.randomUUID === "function"
	) {
		return crypto.randomUUID();
	}
	return `client-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateClientId(): string {
	if (typeof window === "undefined") {
		return "ssr-client";
	}
	try {
		const existing = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
		if (existing && existing.trim().length > 0) {
			return existing;
		}
		const generated = createFallbackClientId();
		window.sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
		return generated;
	} catch {
		return createFallbackClientId();
	}
}

function isValidKeyExchangeMethod(value: unknown): value is KeyExchangeMethod {
	return (
		typeof value === "string" &&
		(KEY_EXCHANGE_METHODS as readonly string[]).includes(value)
	);
}

function isValidAesEngine(value: unknown): value is AesEngine {
	return (
		typeof value === "string" &&
		(AES_ENGINES as readonly string[]).includes(value)
	);
}

function parseStoredSessionPrefs(
	raw: string | null,
	fallback: PersistedSessionPrefs,
): PersistedSessionPrefs | null {
	if (!raw) {
		return null;
	}
	try {
		const parsed = JSON.parse(raw) as Partial<PersistedSessionPrefs>;
		return {
			displayName:
				typeof parsed.displayName === "string" &&
				parsed.displayName.trim().length > 0
					? parsed.displayName.trim()
					: fallback.displayName,
			avatarUrl:
				typeof parsed.avatarUrl === "string" ? parsed.avatarUrl.trim() : "",
			method: isValidKeyExchangeMethod(parsed.method)
				? parsed.method
				: fallback.method,
			aesEngine: isValidAesEngine(parsed.aesEngine)
				? parsed.aesEngine
				: fallback.aesEngine,
		};
	} catch {
		return null;
	}
}

function loadSessionPrefs(): PersistedSessionPrefs {
	const fallback: PersistedSessionPrefs = {
		displayName: "Yiğit",
		avatarUrl: "",
		method: "ECDH",
		aesEngine: "LIBRARY",
	};
	if (typeof window === "undefined") {
		return fallback;
	}
	try {
		const tabPrefs = parseStoredSessionPrefs(
			window.sessionStorage.getItem(TAB_SESSION_PREFS_STORAGE_KEY),
			fallback,
		);
		if (tabPrefs) {
			return tabPrefs;
		}
		const defaultPrefs =
			parseStoredSessionPrefs(
				window.localStorage.getItem(SESSION_PREFS_STORAGE_KEY),
				fallback,
			) ?? fallback;
		// Snapshot defaults into per-tab sessionStorage so future changes in other
		// tabs do not overwrite this open tab across reloads.
		window.sessionStorage.setItem(
			TAB_SESSION_PREFS_STORAGE_KEY,
			JSON.stringify(defaultPrefs),
		);
		return defaultPrefs;
	} catch {
		return fallback;
	}
}

export interface SessionState {
	clientId: string;
	displayName: string;
	avatarUrl: string;
	status: SessionStatus;
	mode: SecurityMode;
	method: KeyExchangeMethod;
	aesEngine: AesEngine;
	sessionKeyHex: string | null;
	metrics: HandshakeMetrics | null;
	handshakeCount: number;
	lastHandshakeAt: number;
	serverTrust: ServerTrustInfo | null;
	handshakeError: string | null;
	publicKeyBase64: string | null;
	keyFingerprintHex: string | null;
}

const initialPrefs = loadSessionPrefs();

export const sessionStore = new Store<SessionState>({
	clientId: getOrCreateClientId(),
	displayName: initialPrefs.displayName,
	avatarUrl: initialPrefs.avatarUrl,
	status: "disconnected",
	mode: "SECURE",
	method: initialPrefs.method,
	aesEngine: initialPrefs.aesEngine,
	sessionKeyHex: null,
	metrics: null,
	handshakeCount: 0,
	lastHandshakeAt: 0,
	serverTrust: null,
	handshakeError: null,
	publicKeyBase64: null,
	keyFingerprintHex: null,
});

if (typeof window !== "undefined") {
	let lastSavedPrefs: PersistedSessionPrefs = {
		displayName: sessionStore.state.displayName,
		avatarUrl: sessionStore.state.avatarUrl,
		method: sessionStore.state.method,
		aesEngine: sessionStore.state.aesEngine,
	};

	sessionStore.subscribe(() => {
		const { displayName, avatarUrl, method, aesEngine } = sessionStore.state;
		if (
			displayName === lastSavedPrefs.displayName &&
			avatarUrl === lastSavedPrefs.avatarUrl &&
			method === lastSavedPrefs.method &&
			aesEngine === lastSavedPrefs.aesEngine
		) {
			return;
		}
		lastSavedPrefs = { displayName, avatarUrl, method, aesEngine };
		const serialized = JSON.stringify(lastSavedPrefs);
		try {
			window.sessionStorage.setItem(TAB_SESSION_PREFS_STORAGE_KEY, serialized);
		} catch {
			// Ignore storage quota or private-mode errors.
		}
		try {
			window.localStorage.setItem(SESSION_PREFS_STORAGE_KEY, serialized);
		} catch {
			// Ignore storage quota or private-mode errors.
		}
	});
}

let handshakeAbortController: AbortController | null = null;
let connectPromise: Promise<void> | null = null;
let connectKind: "transport" | "full" | null = null;

export function cancelPendingHandshake(): void {
	if (handshakeAbortController) {
		handshakeAbortController.abort();
		handshakeAbortController = null;
	}
}

export function setDisplayName(displayName: string): void {
	const nextName = displayName.trim() || "Misafir";
	sessionStore.setState((prev) => ({
		...prev,
		displayName: nextName,
	}));
	syncRelay((adapter) => adapter.updateProfile({ displayName: nextName }));
}

export function setAvatarUrl(avatarUrl: string): void {
	const nextUrl = avatarUrl.trim();
	sessionStore.setState((prev) => ({
		...prev,
		avatarUrl: nextUrl,
	}));
	syncRelay((adapter) => adapter.updateProfile({ avatarUrl: nextUrl }));
}

export function setSessionStatus(status: SessionStatus): void {
	sessionStore.setState((prev) => ({
		...prev,
		status,
		...(status === "disconnected" ? { serverTrust: null } : {}),
	}));
}

export function applySessionPreferences(prefs: {
	displayName?: string;
	avatarUrl?: string;
	mode?: SecurityMode;
	method?: KeyExchangeMethod;
	aesEngine?: AesEngine;
}): void {
	sessionStore.setState((prev) => ({
		...prev,
		...(prefs.displayName !== undefined
			? { displayName: prefs.displayName.trim() || "Misafir" }
			: {}),
		...(prefs.avatarUrl !== undefined
			? { avatarUrl: prefs.avatarUrl.trim() }
			: {}),
		...(prefs.mode !== undefined ? { mode: prefs.mode } : {}),
		...(prefs.method !== undefined ? { method: prefs.method } : {}),
		...(prefs.aesEngine !== undefined ? { aesEngine: prefs.aesEngine } : {}),
	}));
}

export function setSecurityMode(mode: SecurityMode): void {
	const previousMode = sessionStore.state.mode;
	sessionStore.setState((prev) => ({
		...prev,
		mode,
		...(mode === "INSECURE"
			? { sessionKeyHex: null, serverTrust: null, handshakeError: null }
			: {}),
	}));
	if (mode === "SECURE" && previousMode === "INSECURE" && isRelayConnected()) {
		// A method picked while INSECURE is only stored locally, so derive the
		// new key with the store's method instead of the adapter's last one.
		requestKeyExchange(sessionStore.state.method, () => {
			syncRelay((adapter) => adapter.setSecurityMode("SECURE"));
		});
		return;
	}
	syncRelay((adapter) =>
		adapter.setSecurityMode(mode).then(() => {
			if (mode === "SECURE") {
				const metrics = adapter.getHandshakeMetrics?.() ?? null;
				const sessionKeyHex = adapter.getSessionKeyHex?.() ?? null;
				const serverTrust = adapter.getServerTrust?.() ?? null;
				sessionStore.setState((prev) => ({
					...prev,
					...(metrics
						? { metrics, handshakeCount: prev.handshakeCount + 1 }
						: {}),
					...(sessionKeyHex !== null ? { sessionKeyHex } : {}),
					...(serverTrust ? { serverTrust, handshakeError: null } : {}),
					lastHandshakeAt: Date.now(),
				}));
			}
		}),
	);
}

export function setKeyExchangeMethod(method: KeyExchangeMethod): void {
	sessionStore.setState((prev) => ({ ...prev, method }));
}

export function setAesEngine(aesEngine: AesEngine): void {
	sessionStore.setState((prev) => ({ ...prev, aesEngine }));
	syncRelay((adapter) => adapter.setAesEngine(aesEngine));
}

export function isSetupComplete(): boolean {
	return readSetupComplete();
}

export function completeSetup(): void {
	writeSetupComplete();
}

function startConnectFlow(skipHandshake: boolean): Promise<void> {
	assertBrowserCryptoSupport();
	const adapter = getRelayAdapter();
	cancelPendingHandshake();
	const controller = new AbortController();
	handshakeAbortController = controller;
	const state = sessionStore.state;
	const kind: "transport" | "full" = skipHandshake ? "transport" : "full";

	sessionStore.setState((prev) => ({ ...prev, status: "connecting" }));

	let active: Promise<void> | null = null;
	active = (async () => {
		try {
			await ensureClientIdentityLoaded().catch(() => undefined);
			await adapter.connect({
				clientId: state.clientId,
				displayName: state.displayName,
				avatarUrl: state.avatarUrl,
				mode: state.mode,
				method: state.method,
				skipHandshake,
				signal: controller.signal,
			});
			if (handshakeAbortController !== controller) {
				return;
			}
			handshakeAbortController = null;
			await adapter.setAesEngine(sessionStore.state.aesEngine);
			const metrics = adapter.getHandshakeMetrics?.() ?? null;
			const sessionKeyHex = adapter.getSessionKeyHex?.() ?? null;
			const serverTrust = adapter.getServerTrust?.() ?? null;
			sessionStore.setState((prev) => ({
				...prev,
				status: "connected",
				sessionKeyHex,
				...(serverTrust ? { serverTrust, handshakeError: null } : {}),
				...(metrics
					? {
							metrics,
							handshakeCount: prev.handshakeCount + 1,
							lastHandshakeAt: Date.now(),
						}
					: {}),
			}));
		} catch (error) {
			if (handshakeAbortController === controller) {
				handshakeAbortController = null;
				sessionStore.setState((prev) => ({
					...prev,
					status: "error",
					sessionKeyHex: null,
					serverTrust: null,
					handshakeError:
						error instanceof Error ? error.message : "Bağlantı kurulamadı.",
				}));
			}
			throw error;
		} finally {
			if (connectPromise === active) {
				connectPromise = null;
				connectKind = null;
			}
		}
	})();

	connectPromise = active;
	connectKind = kind;
	return active;
}

export async function connectTransportOnly(): Promise<void> {
	assertBrowserCryptoSupport();
	const adapter = getRelayAdapter();
	if (adapter.getStatus() === "connected") {
		sessionStore.setState((prev) => ({ ...prev, status: "connected" }));
		return;
	}
	if (connectPromise) {
		await connectPromise;
		return;
	}
	await startConnectFlow(true);
}

export async function ensureSessionHandshake(
	methodOverride?: KeyExchangeMethod,
): Promise<void> {
	assertBrowserCryptoSupport();
	const targetMethod = methodOverride ?? sessionStore.state.method;
	if (methodOverride) {
		sessionStore.setState((prev) => ({ ...prev, method: targetMethod }));
	}
	await connectTransportOnly();

	const adapter = getRelayAdapter();
	const current = sessionStore.state;
	await adapter.updateProfile({
		displayName: current.displayName,
		avatarUrl: current.avatarUrl,
	});
	await adapter.setAesEngine(current.aesEngine);

	if (current.mode === "SECURE" && adapter.ensureHandshake) {
		const hadSameKey =
			Boolean(adapter.hasSessionKey?.()) &&
			adapter.getHandshakeMetrics?.()?.method === targetMethod;
		if (!hadSameKey) {
			sessionStore.setState((prev) => ({ ...prev, status: "handshaking" }));
		}
		const metrics = await adapter.ensureHandshake(targetMethod);
		const sessionKeyHex = adapter.getSessionKeyHex?.() ?? null;
		const serverTrust = adapter.getServerTrust?.() ?? null;
		sessionStore.setState((prev) => ({
			...prev,
			status: "connected",
			method: targetMethod,
			metrics,
			sessionKeyHex,
			...(serverTrust ? { serverTrust, handshakeError: null } : {}),
			...(!hadSameKey
				? {
						handshakeCount: prev.handshakeCount + 1,
						lastHandshakeAt: Date.now(),
					}
				: {}),
		}));
	} else {
		sessionStore.setState((prev) => ({
			...prev,
			status: "connected",
			sessionKeyHex: adapter.getSessionKeyHex?.() ?? null,
		}));
	}
}

export async function connectSession(): Promise<void> {
	assertBrowserCryptoSupport();
	const adapter = getRelayAdapter();
	if (adapter.getStatus() === "connected") {
		if (sessionStore.state.mode === "SECURE" && !adapter.hasSessionKey?.()) {
			await ensureSessionHandshake(sessionStore.state.method);
			return;
		}
		const metrics = adapter.getHandshakeMetrics?.() ?? null;
		const sessionKeyHex = adapter.getSessionKeyHex?.() ?? null;
		sessionStore.setState((prev) => ({
			...prev,
			status: "connected",
			sessionKeyHex,
			...(metrics && !prev.metrics ? { metrics } : {}),
		}));
		return;
	}

	if (connectPromise) {
		const inFlightKind = connectKind;
		await connectPromise;
		if (
			inFlightKind === "transport" &&
			sessionStore.state.mode === "SECURE" &&
			!adapter.hasSessionKey?.()
		) {
			await ensureSessionHandshake(sessionStore.state.method);
		}
		return;
	}

	await startConnectFlow(false);
}

export function requestKeyExchange(
	method: KeyExchangeMethod,
	onSuccess?: () => void,
): void {
	if (!checkBrowserCryptoCapabilities().supported) {
		sessionStore.setState((prev) => ({
			...prev,
			method,
			status: "error",
		}));
		return;
	}
	cancelPendingHandshake();

	if (!isRelayConnected()) {
		sessionStore.setState((prev) => ({
			...prev,
			method,
		}));
		return;
	}

	sessionStore.setState((prev) => ({
		...prev,
		method,
		status: "handshaking",
	}));

	const controller = new AbortController();
	handshakeAbortController = controller;
	const adapter = getRelayAdapter();
	void adapter
		.rekey(method)
		.then((metrics) => {
			if (handshakeAbortController !== controller) {
				return;
			}
			handshakeAbortController = null;
			const serverTrust = adapter.getServerTrust?.() ?? null;
			sessionStore.setState((prev) => ({
				...prev,
				status: "connected",
				metrics,
				sessionKeyHex: adapter.getSessionKeyHex?.() ?? null,
				...(serverTrust ? { serverTrust, handshakeError: null } : {}),
				handshakeCount: prev.handshakeCount + 1,
				lastHandshakeAt: Date.now(),
			}));
			onSuccess?.();
		})
		.catch((error) => {
			if (handshakeAbortController !== controller) {
				return;
			}
			handshakeAbortController = null;
			sessionStore.setState((prev) => ({
				...prev,
				status: "error",
				serverTrust: null,
				handshakeError:
					error instanceof Error ? error.message : "El sıkışma başarısız oldu.",
			}));
		});
}

/** Loads (or creates) the persistent IndexedDB device identity into session state. */
export async function ensureClientIdentityLoaded(): Promise<void> {
	const identity = await getClientIdentity();
	const [publicKeyBase64, keyFingerprintHex] = await Promise.all([
		getClientPublicKeyBase64(),
		getClientFingerprintHex(),
	]);
	sessionStore.setState((prev) => ({
		...prev,
		publicKeyBase64,
		keyFingerprintHex: keyFingerprintHex || identity.fingerprintHex,
	}));
}
