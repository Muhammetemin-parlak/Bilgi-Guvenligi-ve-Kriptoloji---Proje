import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	readSetupComplete,
	SETUP_COMPLETE_STORAGE_KEY,
	writeSetupComplete,
} from "../features/session/lib/setup-preferences.ts";

function createStorage(initial = new Map<string, string>()): Storage {
	return {
		length: initial.size,
		clear: () => initial.clear(),
		getItem: (key) => initial.get(key) ?? null,
		key: (index) => Array.from(initial.keys())[index] ?? null,
		removeItem: (key) => {
			initial.delete(key);
		},
		setItem: (key, value) => {
			initial.set(key, value);
		},
	};
}

describe("setup preferences", () => {
	it("starts incomplete when no setup state exists", () => {
		assert.equal(readSetupComplete(createStorage()), false);
	});

	it("stores setup completion locally", () => {
		const storage = createStorage();
		writeSetupComplete(storage);
		assert.equal(readSetupComplete(storage), true);
		assert.equal(storage.getItem(SETUP_COMPLETE_STORAGE_KEY), "true");
	});
});
