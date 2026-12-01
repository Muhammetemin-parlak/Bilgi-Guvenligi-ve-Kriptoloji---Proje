export const PROTOCOL_VERSION = 1 as const;

export const FILE_CHUNK_SIZE_BYTES = 65_536; // 64 KiB

export const SECURITY_MODES = ["INSECURE", "SECURE"] as const;
export type SecurityMode = (typeof SECURITY_MODES)[number];

export const KEY_EXCHANGE_METHODS = [
	"RSA-2048",
	"DH-2048",
	"ECDH",
	"KYBER-768",
] as const;
export type KeyExchangeMethod = (typeof KEY_EXCHANGE_METHODS)[number];

export const AES_ENGINES = ["MANUAL", "LIBRARY"] as const;
export type AesEngine = (typeof AES_ENGINES)[number];

export const ERROR_CODES = [
	"BAD_FRAME",
	"UNKNOWN_TYPE",
	"INVALID_PAYLOAD",
	"HANDSHAKE_REQUIRED",
	"MODE_MISMATCH",
	"DECRYPT_FAILED",
	"TARGET_NOT_FOUND",
	"FILE_HASH_MISMATCH",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ReqEnvelope<TData = unknown> {
	v: typeof PROTOCOL_VERSION;
	kind: "req";
	id: string;
	type: string;
	ts: number;
	data: TData;
}

export interface ResSuccessEnvelope<TData = unknown> {
	v: typeof PROTOCOL_VERSION;
	kind: "res";
	re: string;
	ok: true;
	data: TData;
}

export interface ResErrorEnvelope {
	v: typeof PROTOCOL_VERSION;
	kind: "res";
	re: string;
	ok: false;
	error: {
		code: ErrorCode;
		message: string;
	};
}

export type ResEnvelope<TData = unknown> =
	| ResSuccessEnvelope<TData>
	| ResErrorEnvelope;

export interface PushEnvelope<TData = unknown> {
	v: typeof PROTOCOL_VERSION;
	kind: "push";
	type: string;
	ts: number;
	data: TData;
}

export type Envelope = ReqEnvelope | ResEnvelope | PushEnvelope;
