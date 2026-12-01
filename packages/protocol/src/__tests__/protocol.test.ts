import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	FILE_CHUNK_SIZE_BYTES,
	KEY_EXCHANGE_METHODS,
	PROTOCOL_VERSION,
	SECURITY_MODES,
} from "../index.ts";

describe("@kripto/protocol constants", () => {
	it("defines the protocol version and core constants", () => {
		assert.equal(PROTOCOL_VERSION, 1);
		assert.equal(FILE_CHUNK_SIZE_BYTES, 65_536);
		assert.deepEqual(SECURITY_MODES, ["INSECURE", "SECURE"]);
		assert.deepEqual(KEY_EXCHANGE_METHODS, [
			"RSA-2048",
			"DH-2048",
			"ECDH",
			"KYBER-768",
		]);
	});
});
