import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	type SecurityMode,
} from "@kripto/protocol";
import { Store } from "@tanstack/react-store";
import { getRelayAdapter, isRelayConnected, syncRelay } from "@/transport";
import type { HandshakeMetrics, SessionStatus } from "@/types/domain";
import {
	readSetupComplete,
	writeSetupComplete,
} from "../lib/setup-preferences";

const CLIENT_ID_STORAGE_KEY = "kripto:client-id";
const SESSION_PREFS_STORAGE_KEY = "kripto:session-prefs:v1";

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
		const raw = window.localStorage.getItem(SESSION_PREFS_STORAGE_KEY);
		if (!raw) {
			return fallback;
		}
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
	metrics: HandshakeMetrics | null;
	handshakeCount: number;
	lastHandshakeAt: number;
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
	metrics: null,
	handshakeCount: 0,
	lastHandshakeAt: 0,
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
		try {
			window.localStorage.setItem(
				SESSION_PREFS_STORAGE_KEY,
				JSON.stringify(lastSavedPrefs),
			);
		} catch {
			// Ignore storage quota or private-mode errors.
		}
	});
}

let handshakeAbortController: AbortController | null = null;
let connectPromise: Promise<void> | null = null;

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
	sessionStore.setState((prev) => ({ ...prev, status }));
}

export function setSecurityMode(mode: SecurityMode): void {
	sessionStore.setState((prev) => ({ ...prev, mode }));
	syncRelay((adapter) =>
		adapter.setSecurityMode(mode).then(() => {
			if (mode === "SECURE") {
				const metrics = adapter.getHandshakeMetrics?.() ?? null;
				if (metrics) {
					sessionStore.setState((prev) => ({
						...prev,
						metrics,
						handshakeCount: prev.handshakeCount + 1,
						lastHandshakeAt: Date.now(),
					}));
				}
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

export function setHandshakeMetrics(metrics: HandshakeMetrics | null): void {
	sessionStore.setState((prev) => ({ ...prev, metrics }));
}

export function connectSession(): Promise<void> {
	const adapter = getRelayAdapter();
	if (adapter.getStatus() === "connected") {
		const metrics = adapter.getHandshakeMetrics?.() ?? null;
		sessionStore.setState((prev) => ({
			...prev,
			status: "connected",
			...(metrics && !prev.metrics ? { metrics } : {}),
		}));
		return Promise.resolve();
	}

	if (connectPromise) {
		return connectPromise;
	}

	cancelPendingHandshake();
	const controller = new AbortController();
	handshakeAbortController = controller;
	const state = sessionStore.state;

	sessionStore.setState((prev) => ({ ...prev, status: "connecting" }));

	let active: Promise<void> | null = null;
	active = (async () => {
		try {
			await adapter.connect({
				clientId: state.clientId,
				displayName: state.displayName,
				avatarUrl: state.avatarUrl,
				mode: state.mode,
				method: state.method,
				signal: controller.signal,
			});
			if (handshakeAbortController !== controller) {
				return;
			}
			handshakeAbortController = null;
			const metrics = adapter.getHandshakeMetrics?.() ?? null;
			sessionStore.setState((prev) => ({
				...prev,
				status: "connected",
				...(metrics
					? {
							metrics,
							handshakeCount: prev.handshakeCount + 1,
						}
					: {}),
				lastHandshakeAt: Date.now(),
			}));
		} catch (error) {
			if (handshakeAbortController === controller) {
				handshakeAbortController = null;
				sessionStore.setState((prev) => ({ ...prev, status: "error" }));
			}
			throw error;
		} finally {
			if (connectPromise === active) {
				connectPromise = null;
			}
		}
	})();

	connectPromise = active;
	return active;
}

export async function disconnectSession(): Promise<void> {
	cancelPendingHandshake();
	await getRelayAdapter().disconnect();
	sessionStore.setState((prev) => ({ ...prev, status: "disconnected" }));
}

export function requestKeyExchange(method: KeyExchangeMethod): void {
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
	void getRelayAdapter()
		.rekey(method)
		.then((metrics) => {
			if (handshakeAbortController !== controller) {
				return;
			}
			handshakeAbortController = null;
			sessionStore.setState((prev) => ({
				...prev,
				status: "connected",
				metrics,
				handshakeCount: prev.handshakeCount + 1,
				lastHandshakeAt: Date.now(),
			}));
		})
		.catch(() => {
			if (handshakeAbortController !== controller) {
				return;
			}
			handshakeAbortController = null;
			sessionStore.setState((prev) => ({
				...prev,
				status: "error",
			}));
		});
}
