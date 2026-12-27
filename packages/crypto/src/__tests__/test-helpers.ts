import type { KeyExchangeMethod } from "../key-exchange/types.ts";

/** Testlerde kullanılan sabit oturum kimliği. */
export const TEST_CLIENT_ID = "client-1";

/** clientNonce||serverNonce yerine geçen, 64 baytlık sabit test tuzu (0x00..0x3f). */
export const TEST_SALT: Uint8Array = Uint8Array.from({ length: 64 }, (_, i) => i);

/** Protokolün `buildHkdfInfo` biçimiyle aynı: "kripto-v1:enc:<yöntem>:<clientId>". */
export function testHkdfInfo(method: KeyExchangeMethod, clientId = TEST_CLIENT_ID): string {
	return `kripto-v1:enc:${method}:${clientId}`;
}

export const hex = (value: string): Uint8Array => Uint8Array.from(Buffer.from(value, "hex"));
export const toHex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
