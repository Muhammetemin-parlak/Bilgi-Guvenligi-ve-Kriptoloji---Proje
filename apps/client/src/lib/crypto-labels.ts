import {
	AES_ENGINES,
	type AesEngine,
	KEY_EXCHANGE_METHODS,
	type KeyExchangeMethod,
	type SecurityMode,
} from "@kripto/protocol";

export const AES_ENGINE_LABELS: Record<AesEngine, string> = {
	MANUAL: "Manuel AES",
	LIBRARY: "Kütüphane AES",
};

export const SECURITY_MODE_SHORT_LABELS: Record<SecurityMode, string> = {
	SECURE: "Şifreli",
	INSECURE: "Şifresiz",
};

export const ROOM_SECURITY_POLICY_LABELS: Record<SecurityMode, string> = {
	SECURE: "Korumalı",
	INSECURE: "Esnek",
};

export const ROOM_SECURITY_POLICY_DESCRIPTIONS: Record<SecurityMode, string> = {
	SECURE: "Odada yalnızca şifreli gönderim kabul edilir.",
	INSECURE: "Üyeler şifreli veya şifresiz gönderim seçebilir.",
};

export const ROOM_SECURITY_POLICY_OPTIONS: ReadonlyArray<{
	value: SecurityMode;
	label: string;
}> = [
	{
		value: "SECURE",
		label: ROOM_SECURITY_POLICY_LABELS.SECURE,
	},
	{
		value: "INSECURE",
		label: ROOM_SECURITY_POLICY_LABELS.INSECURE,
	},
];

export interface KeyExchangeSpec {
	method: KeyExchangeMethod;
	label: string;
	shortLabel: string;
	category: string;
	standard: string;
	wireFormat: string;
	rounds: 1 | 2;
	typicalPacketBytes: number;
	summary: string;
}

export const KEY_EXCHANGE_SPECS: Record<KeyExchangeMethod, KeyExchangeSpec> = {
	ECDH: {
		method: "ECDH",
		label: "ECDH (P-256)",
		shortLabel: "ECDH",
		category: "Eliptik eğri",
		standard: "NIST P-256 (prime256v1)",
		wireFormat: "65 bayt sıkıştırılmamış nokta (0x04 || X || Y)",
		rounds: 1,
		typicalPacketBytes: 130,
		summary: "Eliptik eğri üzerinde tek turda ortak sır üretir.",
	},
	"KYBER-768": {
		method: "KYBER-768",
		label: "Kyber-768 (ML-KEM)",
		shortLabel: "Kyber",
		category: "Kuantum sonrası",
		standard: "NIST FIPS 203 (ML-KEM-768)",
		wireFormat: "1184 B açık anahtar + 1088 B kapsül (2272 B)",
		rounds: 2,
		typicalPacketBytes: 2272,
		summary: "Kuantum bilgisayarlara dayanıklı anahtar kapsülleme yöntemi.",
	},
	"DH-2048": {
		method: "DH-2048",
		label: "Diffie-Hellman (2048-bit)",
		shortLabel: "DH-2048",
		category: "Klasik modüler",
		standard: "RFC 3526 MODP Group 14 (2048-bit)",
		wireFormat: "256 bayt işaretsiz big-endian açık değer",
		rounds: 1,
		typicalPacketBytes: 512,
		summary: "Modüler üs alma ile tek turda ortak sır üretir.",
	},
	"RSA-2048": {
		method: "RSA-2048",
		label: "RSA-2048 (OAEP)",
		shortLabel: "RSA",
		category: "Açık anahtarlı şifreleme",
		standard: "RSA-2048 OAEP (SHA-256 / MGF1)",
		wireFormat: "~294 B SPKI açık anahtar + 256 B sarılı sır",
		rounds: 2,
		typicalPacketBytes: 550,
		summary: "Oturum sırrı alıcının açık anahtarıyla sarılarak iletilir.",
	},
};

export const KEY_EXCHANGE_OPTIONS: ReadonlyArray<{
	value: KeyExchangeMethod;
	label: string;
}> = KEY_EXCHANGE_METHODS.map((method) => ({
	value: method,
	label: KEY_EXCHANGE_SPECS[method].shortLabel,
}));

export const AES_ENGINE_OPTIONS: ReadonlyArray<{
	value: AesEngine;
	label: string;
}> = AES_ENGINES.map((engine) => ({
	value: engine,
	label: AES_ENGINE_LABELS[engine],
}));

export function formatTransferSecurityMode(
	mode: SecurityMode,
	aesEngine?: AesEngine,
): string {
	if (mode !== "SECURE") {
		return "Güvensiz (Düz Metin)";
	}
	return aesEngine
		? `Güvenli (AES-128-GCM) · ${AES_ENGINE_LABELS[aesEngine]}`
		: "Güvenli (AES-128-GCM)";
}
