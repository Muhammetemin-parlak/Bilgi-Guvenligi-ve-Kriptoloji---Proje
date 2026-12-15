import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	followEnginePreference,
	resolveEffectiveSecurityMode,
	resolveRoomEncryption,
} from "../features/chat/composer/composer-encryption.ts";

describe("composer encryption policy", () => {
	it("does not allow plaintext in a secure room", () => {
		assert.equal(resolveRoomEncryption("NONE", "SECURE", "MANUAL"), "MANUAL");
	});

	it("keeps plaintext selected in an insecure room when the global engine changes", () => {
		assert.equal(followEnginePreference("NONE", "MANUAL"), "NONE");
		assert.equal(resolveRoomEncryption("NONE", "INSECURE", "MANUAL"), "NONE");
	});

	it("follows global AES preference for encrypted messages", () => {
		assert.equal(followEnginePreference("LIBRARY", "MANUAL"), "MANUAL");
		assert.equal(
			resolveRoomEncryption("MANUAL", "SECURE", "LIBRARY"),
			"MANUAL",
		);
	});

	it("enforces SECURE mode at store level even when INSECURE override is requested", () => {
		assert.equal(
			resolveEffectiveSecurityMode("SECURE", "INSECURE", "INSECURE"),
			"SECURE",
		);
		assert.equal(
			resolveEffectiveSecurityMode("SECURE", undefined, "INSECURE"),
			"SECURE",
		);
	});

	it("permits encrypted or plaintext messages in an INSECURE room and falls back when room is missing", () => {
		assert.equal(
			resolveEffectiveSecurityMode("INSECURE", "SECURE", "SECURE"),
			"SECURE",
		);
		assert.equal(
			resolveEffectiveSecurityMode("INSECURE", "INSECURE", "SECURE"),
			"INSECURE",
		);
		assert.equal(
			resolveEffectiveSecurityMode("INSECURE", undefined, "SECURE"),
			"INSECURE",
		);
		assert.equal(
			resolveEffectiveSecurityMode(undefined, undefined, "SECURE"),
			"SECURE",
		);
	});
});
