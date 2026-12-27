import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	createIndexedDbIdentityStorage,
	getClientFingerprintHex,
	getClientIdentity,
	getClientPublicKeyBase64,
	resetClientIdentityForTests,
	setClientIdentityStorage,
	signWithClientIdentity,
} from "../lib/client-identity.ts";
import { base64ToBytes, bytesToBase64 } from "../lib/encoding.ts";

describe("client identity (IndexedDB, non-extractable)", () => {
	it("creates a persistent identity and reuses it across cache resets", async () => {
		setClientIdentityStorage(createIndexedDbIdentityStorage(undefined));
		resetClientIdentityForTests();

		const first = await getClientIdentity();
		assert.equal(first.publicKeyBase64.length, 88);
		assert.equal(base64ToBytes(first.publicKeyBase64).byteLength, 65);
		assert.match(first.fingerprintHex, /^[0-9a-f]{64}$/);
		assert.equal(first.privateKey.extractable, false);

		resetClientIdentityForTests();
		const second = await getClientIdentity();
		assert.equal(second.publicKeyBase64, first.publicKeyBase64);
		assert.equal(second.fingerprintHex, first.fingerprintHex);
		assert.equal(await getClientPublicKeyBase64(), first.publicKeyBase64);
		assert.equal(await getClientFingerprintHex(), first.fingerprintHex);
	});

	it("signs bytes verifiable with the raw public key, and rejects tampering", async () => {
		setClientIdentityStorage(createIndexedDbIdentityStorage(undefined));
		resetClientIdentityForTests();
		const identity = await getClientIdentity();

		const message = new TextEncoder().encode("dosya yazar imzasi");
		const signature = await signWithClientIdentity(message);
		assert.equal(signature.byteLength, 64);

		const publicKey = await crypto.subtle.importKey(
			"raw",
			base64ToBytes(identity.publicKeyBase64) as BufferSource,
			{ name: "ECDSA", namedCurve: "P-256" },
			false,
			["verify"],
		);
		assert.equal(
			await crypto.subtle.verify(
				{ name: "ECDSA", hash: "SHA-256" },
				publicKey,
				signature as BufferSource,
				message as BufferSource,
			),
			true,
		);
		const tampered = new Uint8Array(message);
		tampered[0] = (tampered[0] ?? 0) ^ 0xff;
		assert.equal(
			await crypto.subtle.verify(
				{ name: "ECDSA", hash: "SHA-256" },
				publicKey,
				signature as BufferSource,
				tampered as BufferSource,
			),
			false,
		);
		assert.equal(bytesToBase64(signature).length, 88);
	});
});
