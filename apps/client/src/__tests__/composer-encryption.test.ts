import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	resolveComposerEncryption,
	resolveEffectiveSecurityMode,
} from "../features/chat/composer/composer-encryption.ts";

describe("composer encryption policy", () => {
	it("uses the requested mode when provided and falls back to the Security Center mode", () => {
		assert.equal(resolveEffectiveSecurityMode("SECURE", "INSECURE"), "SECURE");
		assert.equal(
			resolveEffectiveSecurityMode("INSECURE", "SECURE"),
			"INSECURE",
		);
		assert.equal(resolveEffectiveSecurityMode(undefined, "SECURE"), "SECURE");
		assert.equal(
			resolveEffectiveSecurityMode(undefined, "INSECURE"),
			"INSECURE",
		);
	});

	it("follows the configured AES engine when Security Center is SECURE", () => {
		assert.deepEqual(resolveComposerEncryption("SECURE", "MANUAL"), {
			encryption: "MANUAL",
			mode: "SECURE",
		});
		assert.deepEqual(resolveComposerEncryption("SECURE", "LIBRARY"), {
			encryption: "LIBRARY",
			mode: "SECURE",
		});
	});

	it("selects NONE when Security Center is INSECURE", () => {
		assert.deepEqual(resolveComposerEncryption("INSECURE", "MANUAL"), {
			encryption: "NONE",
			mode: "INSECURE",
		});
	});
});
