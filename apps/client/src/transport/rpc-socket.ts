import type {
	Envelope,
	ErrorCode,
	PushEnvelope,
	ReqEnvelope,
	ResEnvelope,
} from "@kripto/protocol";
import { utf8ByteLength } from "../lib/encoding.ts";
import { createAbortError, isRecord } from "./parsers.ts";

/**
 * Browser-safe subset of the Envelope v1 constants.
 *
 * The protocol package re-exports Buffer-based helpers, so this module inlines
 * the numeric constants instead of importing runtime values from it.
 */
export const PROTOCOL_VERSION = 1;
export const MAX_FRAME_BYTES = 1_048_576;
export const MAX_IN_FLIGHT = 64;
export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

export type RpcSocketStatus = "idle" | "connecting" | "open" | "closed";

export interface WireFrameEvent {
	id: string;
	direction: "outbound" | "inbound";
	rawJson: string;
	byteLength: number;
	timestamp: number;
	envelope: Envelope;
}

/**
 * Minimal structural WebSocket surface. It matches both the browser
 * `WebSocket` and lightweight Node test doubles without DOM-only casts.
 */
export interface WebSocketLike {
	readonly readyState: number;
	send(data: string): void;
	close(code?: number, reason?: string): void;
	addEventListener(type: string, listener: (event: unknown) => void): void;
	removeEventListener(type: string, listener: (event: unknown) => void): void;
}

export interface RpcSocketOptions {
	WebSocketImpl?: new (url: string) => WebSocketLike;
	defaultTimeoutMs?: number;
}

type PushHandler = (envelope: PushEnvelope<unknown>) => void;
type WireFrameHandler = (event: WireFrameEvent) => void;
type StatusHandler = (status: RpcSocketStatus) => void;

interface PendingRequest {
	type: string;
	resolve: (data: unknown) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
	signal?: AbortSignal;
	onAbort?: () => void;
}

export class RequestTimeoutError extends Error {
	readonly requestType: string;
	readonly timeoutMs: number;

	constructor(requestType: string, timeoutMs: number) {
		super(`İstek zaman aşımına uğradı: ${requestType} (${timeoutMs} ms).`);
		this.name = "RequestTimeoutError";
		this.requestType = requestType;
		this.timeoutMs = timeoutMs;
	}
}

export class RemoteError extends Error {
	readonly code: ErrorCode | string;

	constructor(code: ErrorCode | string, message: string) {
		super(message);
		this.name = "RemoteError";
		this.code = code;
	}
}

function readEventData(event: unknown): unknown {
	if (typeof event === "object" && event !== null && "data" in event) {
		return (event as { data?: unknown }).data;
	}
	return undefined;
}

function readCloseCode(event: unknown): number | undefined {
	if (typeof event === "object" && event !== null && "code" in event) {
		const code = (event as { code?: unknown }).code;
		return typeof code === "number" ? code : undefined;
	}
	return undefined;
}

function isEnvelope(value: unknown): value is Envelope {
	if (!isRecord(value) || value.v !== PROTOCOL_VERSION) {
		return false;
	}
	if (value.kind === "req") {
		return (
			typeof value.id === "string" &&
			typeof value.type === "string" &&
			typeof value.ts === "number" &&
			"data" in value
		);
	}
	if (value.kind === "res") {
		if (typeof value.re !== "string" || typeof value.ok !== "boolean") {
			return false;
		}
		if (value.ok) {
			return "data" in value;
		}
		return (
			isRecord(value.error) &&
			typeof value.error.code === "string" &&
			typeof value.error.message === "string"
		);
	}
	if (value.kind === "push") {
		return (
			typeof value.type === "string" &&
			typeof value.ts === "number" &&
			"data" in value
		);
	}
	return false;
}

function getEnvelopeId(envelope: Envelope): string {
	if (envelope.kind === "req") {
		return envelope.id;
	}
	if (envelope.kind === "res") {
		return envelope.re;
	}
	return `${envelope.type}:${envelope.ts}`;
}

export class RpcSocket {
	private readonly WebSocketImpl?: new (
		url: string,
	) => WebSocketLike;
	private readonly defaultTimeoutMs: number;

	private socket: WebSocketLike | null = null;
	private statusValue: RpcSocketStatus = "idle";
	private nextRequestId = 1;
	private readonly pending = new Map<string, PendingRequest>();
	private readonly pushHandlers = new Map<string, Set<PushHandler>>();
	private readonly wireFrameHandlers = new Set<WireFrameHandler>();
	private readonly statusHandlers = new Set<StatusHandler>();

	private readonly handleSocketMessage = (event: unknown): void => {
		this.processSocketData(readEventData(event));
	};

	private readonly handleSocketClose = (event: unknown): void => {
		const code = readCloseCode(event);
		const reason =
			code === undefined
				? "WebSocket bağlantısı kapandı."
				: `WebSocket bağlantısı kapandı (kod: ${code}).`;
		this.finalizeSocket(reason);
	};

	private readonly handleSocketError = (): void => {
		// Browser WebSockets always follow an error with a close event. The close
		// handler performs the cleanup, so this listener intentionally stays quiet.
	};

	constructor(options: RpcSocketOptions = {}) {
		this.WebSocketImpl = options.WebSocketImpl;
		this.defaultTimeoutMs =
			options.defaultTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
	}

	public get status(): RpcSocketStatus {
		return this.statusValue;
	}

	public connect(
		url: string,
		options: { signal?: AbortSignal; timeoutMs?: number } = {},
	): Promise<void> {
		if (this.statusValue === "open" || this.statusValue === "connecting") {
			return Promise.reject(
				new Error("WebSocket bağlantısı zaten açık veya kuruluyor."),
			);
		}

		const Impl = this.WebSocketImpl ?? getDefaultWebSocketImpl();
		if (!Impl) {
			return Promise.reject(
				new Error("Bu ortamda WebSocket desteği bulunmuyor."),
			);
		}

		const signal = options.signal;
		if (signal?.aborted) {
			return Promise.reject(createAbortError());
		}

		this.detachSocketListeners();
		this.socket = null;
		this.setStatus("connecting");

		let socket: WebSocketLike;
		try {
			socket = new Impl(url);
		} catch (error) {
			this.setStatus("closed");
			return Promise.reject(
				error instanceof Error
					? error
					: new Error("WebSocket bağlantısı oluşturulamadı."),
			);
		}

		this.socket = socket;
		const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;

		return new Promise<void>((resolve, reject) => {
			let settled = false;
			let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

			const cleanup = (): void => {
				if (timeoutTimer) {
					clearTimeout(timeoutTimer);
				}
				socket.removeEventListener("open", onOpen);
				socket.removeEventListener("error", onError);
				socket.removeEventListener("close", onClose);
				signal?.removeEventListener("abort", onAbort);
			};

			const fail = (error: Error): void => {
				if (settled) {
					return;
				}
				settled = true;
				cleanup();
				if (this.socket === socket) {
					this.socket = null;
				}
				try {
					socket.close();
				} catch {
					// The socket may already be closing or closed.
				}
				this.rejectAllPending(error);
				this.setStatus("closed");
				reject(error);
			};

			const onOpen = (): void => {
				if (settled) {
					return;
				}
				settled = true;
				cleanup();
				this.attachSocketListeners(socket);
				this.setStatus("open");
				resolve();
			};

			const onError = (): void => {
				fail(new Error("WebSocket bağlantısı kurulamadı."));
			};

			const onClose = (): void => {
				fail(new Error("WebSocket bağlantısı açılmadan kapandı."));
			};

			const onAbort = (): void => {
				fail(createAbortError());
			};

			timeoutTimer = setTimeout(() => {
				fail(
					new Error(`WebSocket bağlantısı ${timeoutMs} ms içinde açılmadı.`),
				);
			}, timeoutMs);

			socket.addEventListener("open", onOpen);
			socket.addEventListener("error", onError);
			socket.addEventListener("close", onClose);
			signal?.addEventListener("abort", onAbort, { once: true });
		});
	}

	public disconnect(code = 1000, reason = "İstemci bağlantıyı kapattı."): void {
		const socket = this.socket;
		this.detachSocketListeners();
		this.socket = null;

		if (socket) {
			try {
				socket.close(code, reason);
			} catch {
				// Closing an already closed socket is harmless.
			}
		}

		this.rejectAllPending(new Error("Bağlantı kapatıldı."));
		this.setStatus("closed");
	}

	public request<TReq = unknown, TRes = unknown>(
		type: string,
		data: TReq,
		options: { timeoutMs?: number; signal?: AbortSignal } = {},
	): Promise<TRes> {
		if (this.statusValue !== "open" || !this.socket) {
			return Promise.reject(
				new Error("İstek göndermek için WebSocket bağlantısı açık olmalı."),
			);
		}

		if (this.pending.size >= MAX_IN_FLIGHT) {
			return Promise.reject(
				new Error(`Aynı anda en fazla ${MAX_IN_FLIGHT} istek gönderilebilir.`),
			);
		}

		const signal = options.signal;
		if (signal?.aborted) {
			return Promise.reject(createAbortError());
		}

		const id = `r${this.nextRequestId}`;
		const envelope: ReqEnvelope<TReq> = {
			v: PROTOCOL_VERSION,
			kind: "req",
			id,
			type,
			ts: Date.now(),
			data,
		};
		const rawJson = JSON.stringify(envelope);
		const byteLength = utf8ByteLength(rawJson);

		if (byteLength > MAX_FRAME_BYTES) {
			return Promise.reject(
				new Error(
					`Çerçeve boyutu üst sınırı (${MAX_FRAME_BYTES} bayt) aşıldı.`,
				),
			);
		}

		this.nextRequestId += 1;
		const socket = this.socket;
		const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;

		return new Promise<TRes>((resolve, reject) => {
			const timer = setTimeout(() => {
				const pending = this.takePending(id);
				pending?.reject(new RequestTimeoutError(type, timeoutMs));
			}, timeoutMs);

			const onAbort = (): void => {
				const pending = this.takePending(id);
				pending?.reject(createAbortError());
			};

			signal?.addEventListener("abort", onAbort, { once: true });

			this.pending.set(id, {
				type,
				resolve: resolve as (value: unknown) => void,
				reject,
				timer,
				signal,
				onAbort,
			});

			try {
				socket.send(rawJson);
			} catch (error) {
				const pending = this.takePending(id);
				pending?.reject(
					error instanceof Error ? error : new Error("İstek gönderilemedi."),
				);
				return;
			}

			this.emitWireFrame({
				id,
				direction: "outbound",
				rawJson,
				byteLength,
				timestamp: Date.now(),
				envelope,
			});
		});
	}

	public onPush<TData = unknown>(
		type: string | "*",
		handler: (envelope: PushEnvelope<TData>) => void,
	): () => void {
		let handlers = this.pushHandlers.get(type);
		if (!handlers) {
			handlers = new Set<PushHandler>();
			this.pushHandlers.set(type, handlers);
		}

		const wrapped = handler as unknown as PushHandler;
		handlers.add(wrapped);

		return () => {
			const current = this.pushHandlers.get(type);
			if (!current) {
				return;
			}
			current.delete(wrapped);
			if (current.size === 0) {
				this.pushHandlers.delete(type);
			}
		};
	}

	public onWireFrame(handler: (event: WireFrameEvent) => void): () => void {
		this.wireFrameHandlers.add(handler);
		return () => {
			this.wireFrameHandlers.delete(handler);
		};
	}

	public onStatusChange(
		handler: (status: RpcSocketStatus) => void,
	): () => void {
		this.statusHandlers.add(handler);
		return () => {
			this.statusHandlers.delete(handler);
		};
	}

	private processSocketData(data: unknown): void {
		if (typeof data === "string") {
			this.processIncomingText(data);
			return;
		}

		if (data instanceof ArrayBuffer) {
			this.processIncomingText(new TextDecoder().decode(data));
			return;
		}

		if (data instanceof Uint8Array) {
			this.processIncomingText(new TextDecoder().decode(data));
			return;
		}

		if (typeof Blob !== "undefined" && data instanceof Blob) {
			void data
				.text()
				.then((text) => {
					this.processIncomingText(text);
				})
				.catch(() => {
					// Ignore unreadable binary frames.
				});
		}
	}

	private processIncomingText(rawJson: string): void {
		const byteLength = utf8ByteLength(rawJson);
		if (byteLength > MAX_FRAME_BYTES) {
			this.finalizeSocket(
				`Gelen çerçeve boyutu üst sınırı (${MAX_FRAME_BYTES} bayt) aştı.`,
				1009,
				"Çerçeve boyutu üst sınırı aşıldı.",
			);
			return;
		}

		let parsed: unknown;
		try {
			parsed = JSON.parse(rawJson);
		} catch {
			return;
		}

		if (!isEnvelope(parsed)) {
			return;
		}

		this.emitWireFrame({
			id: getEnvelopeId(parsed),
			direction: "inbound",
			rawJson,
			byteLength,
			timestamp: Date.now(),
			envelope: parsed,
		});

		if (parsed.kind === "res") {
			this.handleResponse(parsed);
			return;
		}

		if (parsed.kind === "push") {
			this.dispatchPush(parsed);
		}
	}

	private handleResponse(envelope: ResEnvelope): void {
		const pending = this.takePending(envelope.re);
		if (!pending) {
			return;
		}

		if (envelope.ok) {
			pending.resolve(envelope.data);
			return;
		}

		pending.reject(
			new RemoteError(envelope.error.code, envelope.error.message),
		);
	}

	private dispatchPush(envelope: PushEnvelope<unknown>): void {
		const typedHandlers = this.pushHandlers.get(envelope.type);
		const wildcardHandlers = this.pushHandlers.get("*");
		if (!typedHandlers && !wildcardHandlers) {
			return;
		}

		for (const handler of typedHandlers ?? []) {
			this.safeCall(handler, envelope);
		}
		for (const handler of wildcardHandlers ?? []) {
			this.safeCall(handler, envelope);
		}
	}

	private safeCall(
		handler: PushHandler,
		envelope: PushEnvelope<unknown>,
	): void {
		try {
			handler(envelope);
		} catch {
			// Push listeners must not break the socket reader loop.
		}
	}

	private emitWireFrame(event: WireFrameEvent): void {
		for (const handler of [...this.wireFrameHandlers]) {
			try {
				handler(event);
			} catch {
				// Inspector listeners must not break the socket reader loop.
			}
		}
	}

	private setStatus(status: RpcSocketStatus): void {
		if (this.statusValue === status) {
			return;
		}
		this.statusValue = status;
		for (const handler of [...this.statusHandlers]) {
			try {
				handler(status);
			} catch {
				// Status listeners must not break reconnect logic.
			}
		}
	}

	private attachSocketListeners(socket: WebSocketLike): void {
		socket.addEventListener("message", this.handleSocketMessage);
		socket.addEventListener("close", this.handleSocketClose);
		socket.addEventListener("error", this.handleSocketError);
	}

	private detachSocketListeners(): void {
		const socket = this.socket;
		if (!socket) {
			return;
		}
		socket.removeEventListener("message", this.handleSocketMessage);
		socket.removeEventListener("close", this.handleSocketClose);
		socket.removeEventListener("error", this.handleSocketError);
	}

	private finalizeSocket(
		message: string,
		closeCode?: number,
		closeReason?: string,
	): void {
		const socket = this.socket;
		this.detachSocketListeners();
		this.socket = null;
		if (socket && closeCode !== undefined) {
			try {
				socket.close(closeCode, closeReason);
			} catch {
				// The socket may already be closed by the remote peer.
			}
		}
		this.rejectAllPending(new Error(message));
		this.setStatus("closed");
	}

	private takePending(id: string): PendingRequest | undefined {
		const pending = this.pending.get(id);
		if (!pending) {
			return undefined;
		}
		this.pending.delete(id);
		clearTimeout(pending.timer);
		if (pending.signal && pending.onAbort) {
			pending.signal.removeEventListener("abort", pending.onAbort);
		}
		return pending;
	}

	private rejectAllPending(error: Error): void {
		for (const [id, pending] of [...this.pending.entries()]) {
			this.pending.delete(id);
			clearTimeout(pending.timer);
			if (pending.signal && pending.onAbort) {
				pending.signal.removeEventListener("abort", pending.onAbort);
			}
			pending.reject(error);
		}
	}
}

function getDefaultWebSocketImpl():
	| (new (
			url: string,
	  ) => WebSocketLike)
	| undefined {
	if (typeof globalThis.WebSocket === "undefined") {
		return undefined;
	}
	return globalThis.WebSocket as unknown as new (
		url: string,
	) => WebSocketLike;
}
