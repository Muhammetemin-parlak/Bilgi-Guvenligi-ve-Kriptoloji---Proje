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

	it("enables only AES options and disables plaintext when Security Center is SECURE", () => {
		const resolution = resolveComposerEncryption("SECURE", "MANUAL");

		assert.equal(resolution.encryption, "MANUAL");
		assert.equal(resolution.mode, "SECURE");
		assert.equal(resolution.options.LIBRARY.disabled, false);
		assert.equal(resolution.options.MANUAL.disabled, false);
		assert.equal(resolution.options.NONE.disabled, true);
		assert.match(
			resolution.options.NONE.disabledReason ?? "",
			/Güvenlik Merkezi/i,
		);
	});

	it("follows the configured AES engine when Security Center is SECURE", () => {
		const resolution = resolveComposerEncryption("SECURE", "LIBRARY");

		assert.equal(resolution.encryption, "LIBRARY");
		assert.equal(resolution.mode, "SECURE");
		assert.equal(resolution.options.LIBRARY.disabled, false);
		assert.equal(resolution.options.MANUAL.disabled, false);
	});

	it("enables only plaintext and disables AES options when Security Center is INSECURE", () => {
		const resolution = resolveComposerEncryption("INSECURE", "MANUAL");

		assert.equal(resolution.encryption, "NONE");
		assert.equal(resolution.mode, "INSECURE");
		assert.equal(resolution.options.NONE.disabled, false);
		assert.equal(resolution.options.LIBRARY.disabled, true);
		assert.equal(resolution.options.MANUAL.disabled, true);
		assert.match(
			resolution.options.LIBRARY.disabledReason ?? "",
			/Güvenlik Merkezi/i,
		);
		assert.match(
			resolution.options.MANUAL.disabledReason ?? "",
			/Güvenlik Merkezi/i,
		);
	});
});
