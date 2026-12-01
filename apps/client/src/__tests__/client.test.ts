import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AES_KEY_LENGTH_BYTES } from "@kripto/crypto";
import { PROTOCOL_VERSION } from "@kripto/protocol";

describe("@kripto/client workspace imports", () => {
	it("imports the shared protocol and crypto packages", () => {
		assert.equal(PROTOCOL_VERSION, 1);
		assert.equal(AES_KEY_LENGTH_BYTES, 16);
	});
});
