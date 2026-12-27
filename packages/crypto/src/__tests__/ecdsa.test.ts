import assert from "node:assert/strict";
import {
	createHash,
	createPrivateKey,
	createPublicKey,
	sign as nodeSign,
	verify as nodeVerify,
} from "node:crypto";
import { describe, it } from "node:test";
import { decodeBase64, encodeBase64 } from "../common/bytes.ts";
import {
	assertEcdsaP256Sha256Base64,
	ecdsaP256PublicKeyRawFromJwk,
	exportEcdsaP256PrivateKeyJwk,
	fingerprintPublicKeyHex,
	generateEcdsaP256KeyPair,
	importEcdsaP256PrivateKeyJwk,
	importEcdsaP256PublicKey,
	parseP256PublicKeyBase64,
	signEcdsaP256Sha256,
	signEcdsaP256Sha256Base64,
	verifyEcdsaP256Sha256,
	verifyEcdsaP256Sha256Base64,
} from "../signatures/ecdsa.ts";
import { InvalidPayloadError, InvalidSignatureError } from "../signatures/errors.ts";
import { toHex } from "./test-helpers.ts";

const MESSAGE = new TextEncoder().encode("canonical byte sequence: kripto-cert-v1");

function nodePublicKeyFromRaw(raw: Uint8Array) {
	return createPublicKey({
		key: {
			kty: "EC",
			crv: "P-256",
			x: Buffer.from(raw.subarray(1, 33)).toString("base64url"),
			y: Buffer.from(raw.subarray(33, 65)).toString("base64url"),
		},
		format: "jwk",
	});
}

describe("ECDSA P-256: key generation", () => {
	it("private key is non-extractable by default; public key is a 65-byte SEC1 point", async () => {
		const pair = await generateEcdsaP256KeyPair();
		assert.equal(pair.privateKey.extractable, false);
		assert.deepEqual([...pair.privateKey.usages], ["sign"]);
		assert.deepEqual([...pair.publicKey.usages], ["verify"]);
		assert.equal(pair.publicKeyRaw.length, 65);
		assert.equal(pair.publicKeyRaw[0], 0x04);
		assert.equal(decodeBase64(pair.publicKeyBase64).length, 65);

		await assert.rejects(() => crypto.subtle.exportKey("jwk", pair.privateKey));
		await assert.rejects(() => crypto.subtle.exportKey("pkcs8", pair.privateKey));
		await assert.rejects(() => exportEcdsaP256PrivateKeyJwk(pair.privateKey));
		// Public keys are always exportable per WebCrypto specification.
		assert.equal(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)).length, 65);
	});

	it("generates a distinct key pair on each call", async () => {
		const a = await generateEcdsaP256KeyPair();
		const b = await generateEcdsaP256KeyPair();
		assert.notEqual(a.publicKeyBase64, b.publicKeyBase64);
	});

	it("exports JWK when extractablePrivateKey is true and re-imports verifiably", async () => {
		const pair = await generateEcdsaP256KeyPair({ extractablePrivateKey: true });
		const jwk = await exportEcdsaP256PrivateKeyJwk(pair.privateKey);
		assert.equal(jwk.kty, "EC");
		assert.equal(jwk.crv, "P-256");
		assert.equal(toHex(ecdsaP256PublicKeyRawFromJwk(jwk)), toHex(pair.publicKeyRaw));

		const restored = await importEcdsaP256PrivateKeyJwk(jwk);
		assert.equal(restored.extractable, false); // default: restored key is also non-extractable
		const signature = await signEcdsaP256Sha256(restored, MESSAGE);
		assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, MESSAGE, signature), true);
	});

	it("rejects malformed JWKs", async () => {
		const pair = await generateEcdsaP256KeyPair({ extractablePrivateKey: true });
		const jwk = await exportEcdsaP256PrivateKeyJwk(pair.privateKey);
		await assert.rejects(() => importEcdsaP256PrivateKeyJwk({ ...jwk, crv: "P-384" } as never), InvalidPayloadError);
		await assert.rejects(() => importEcdsaP256PrivateKeyJwk({ ...jwk, d: undefined } as never), InvalidPayloadError);
		await assert.rejects(() => importEcdsaP256PrivateKeyJwk({ ...jwk, d: "AAAA" }), InvalidPayloadError);
		assert.throws(() => ecdsaP256PublicKeyRawFromJwk({ ...jwk, x: "AAAA" }), InvalidPayloadError);
	});
});

describe("ECDSA P-256: signing and verification", () => {
	it("produces and verifies randomized 64-byte P1363 signatures", async () => {
		const pair = await generateEcdsaP256KeyPair();
		const first = await signEcdsaP256Sha256(pair.privateKey, MESSAGE);
		const second = await signEcdsaP256Sha256(pair.privateKey, MESSAGE);
		assert.equal(first.length, 64);
		assert.notEqual(toHex(first), toHex(second)); // fresh nonce k per signature
		assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, MESSAGE, first), true);
		assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, MESSAGE, second), true);

		const base64 = await signEcdsaP256Sha256Base64(pair.privateKey, MESSAGE);
		assert.equal(decodeBase64(base64).length, 64);
		assert.equal(await verifyEcdsaP256Sha256Base64(pair.publicKeyBase64, MESSAGE, base64), true);
		await assert.doesNotReject(() => assertEcdsaP256Sha256Base64(pair.publicKeyBase64, MESSAGE, base64));
	});

	it("interoperates bidirectionally with Node built-in ECDSA (IEEE P1363)", async () => {
		const pair = await generateEcdsaP256KeyPair({ extractablePrivateKey: true });
		const jwk = await exportEcdsaP256PrivateKeyJwk(pair.privateKey);

		// Node verifies our signature.
		const ours = await signEcdsaP256Sha256(pair.privateKey, MESSAGE);
		assert.equal(
			nodeVerify("sha256", MESSAGE, { key: nodePublicKeyFromRaw(pair.publicKeyRaw), dsaEncoding: "ieee-p1363" }, ours),
			true,
		);

		// We verify Node's signature.
		const theirs = nodeSign("sha256", MESSAGE, {
			key: createPrivateKey({ key: jwk as never, format: "jwk" }),
			dsaEncoding: "ieee-p1363",
		});
		assert.equal(theirs.length, 64);
		assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, MESSAGE, new Uint8Array(theirs)), true);
	});

	it("fails verification when any single bit of the signature is flipped", async () => {
		const pair = await generateEcdsaP256KeyPair();
		const signature = await signEcdsaP256Sha256(pair.privateKey, MESSAGE);
		for (let byte = 0; byte < signature.length; byte += 1) {
			for (let bit = 0; bit < 8; bit += 1) {
				const tampered = Uint8Array.from(signature);
				tampered[byte] = (tampered[byte] as number) ^ (1 << bit);
				assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, MESSAGE, tampered), false);
			}
		}
	});

	it("rejects 1-bit message tampering, another key, and empty message", async () => {
		const pair = await generateEcdsaP256KeyPair();
		const other = await generateEcdsaP256KeyPair();
		const signature = await signEcdsaP256Sha256(pair.privateKey, MESSAGE);

		const tamperedMessage = Uint8Array.from(MESSAGE);
		tamperedMessage[0] = (tamperedMessage[0] as number) ^ 1;
		assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, tamperedMessage, signature), false);
		assert.equal(await verifyEcdsaP256Sha256(other.publicKeyRaw, MESSAGE, signature), false);
		assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, new Uint8Array(0), signature), false);
	});

	it("returns false and never throws for malformed inputs (fail closed)", async () => {
		const pair = await generateEcdsaP256KeyPair();
		const signature = await signEcdsaP256Sha256(pair.privateKey, MESSAGE);
		const sigB64 = encodeBase64(signature);

		// Invalid signature lengths (including DER-encoded lengths).
		for (const length of [0, 1, 63, 65, 70, 72]) {
			assert.equal(await verifyEcdsaP256Sha256(pair.publicKeyRaw, MESSAGE, new Uint8Array(length)), false);
		}
		// Malformed Base64.
		assert.equal(await verifyEcdsaP256Sha256Base64(pair.publicKeyBase64, MESSAGE, "%%%not-base64%%%"), false);
		assert.equal(await verifyEcdsaP256Sha256Base64(pair.publicKeyBase64, MESSAGE, ""), false);
		assert.equal(await verifyEcdsaP256Sha256Base64("%%%", MESSAGE, sigB64), false);
		// Wrong-length, wrong-prefix, or off-curve public keys.
		assert.equal(await verifyEcdsaP256Sha256Base64(encodeBase64(new Uint8Array(65)), MESSAGE, sigB64), false);
		assert.equal(await verifyEcdsaP256Sha256Base64(encodeBase64(pair.publicKeyRaw.subarray(0, 64)), MESSAGE, sigB64), false);
		const compressedPrefix = Uint8Array.from(pair.publicKeyRaw);
		compressedPrefix[0] = 0x02;
		assert.equal(await verifyEcdsaP256Sha256(compressedPrefix, MESSAGE, signature), false);
		const offCurve = Uint8Array.from(pair.publicKeyRaw);
		offCurve[64] = (offCurve[64] as number) ^ 0xff;
		assert.equal(await verifyEcdsaP256Sha256(offCurve, MESSAGE, signature), false);

		await assert.rejects(
			() => assertEcdsaP256Sha256Base64(pair.publicKeyBase64, MESSAGE, "AAAA"),
			(error: unknown) => error instanceof InvalidSignatureError && error.code === "INVALID_SIGNATURE",
		);
	});

	it("rejects importing off-curve or malformed public keys (InvalidPayloadError / INVALID_PAYLOAD)", async () => {
		const pair = await generateEcdsaP256KeyPair();
		const offCurve = Uint8Array.from(pair.publicKeyRaw);
		offCurve[64] = (offCurve[64] as number) ^ 0xff;
		const isInvalidPayload = (error: unknown) =>
			error instanceof InvalidPayloadError && error.code === "INVALID_PAYLOAD";

		await assert.rejects(() => importEcdsaP256PublicKey(offCurve), isInvalidPayload);
		await assert.rejects(() => importEcdsaP256PublicKey(pair.publicKeyRaw.subarray(0, 64)), isInvalidPayload);
		await assert.rejects(() => importEcdsaP256PublicKey(new Uint8Array(65)), isInvalidPayload);
		assert.throws(() => parseP256PublicKeyBase64("nope!"), isInvalidPayload);
		assert.throws(() => parseP256PublicKeyBase64(encodeBase64(new Uint8Array(33))), isInvalidPayload);
	});
});

describe("ECDSA P-256: public key fingerprint", () => {
	it("computes SHA-256 digest of the 65-byte raw public key (64-char lowercase hex)", async () => {
		const pair = await generateEcdsaP256KeyPair();
		const expected = createHash("sha256").update(pair.publicKeyRaw).digest("hex");
		const fromRaw = await fingerprintPublicKeyHex(pair.publicKeyRaw);
		assert.match(fromRaw, /^[0-9a-f]{64}$/);
		assert.equal(fromRaw, expected);
		assert.equal(await fingerprintPublicKeyHex(pair.publicKeyBase64), expected);
	});

	it("produces distinct fingerprints for distinct keys and rejects invalid keys", async () => {
		const a = await generateEcdsaP256KeyPair();
		const b = await generateEcdsaP256KeyPair();
		assert.notEqual(await fingerprintPublicKeyHex(a.publicKeyRaw), await fingerprintPublicKeyHex(b.publicKeyRaw));
		await assert.rejects(() => fingerprintPublicKeyHex(new Uint8Array(64)), InvalidPayloadError);
		await assert.rejects(() => fingerprintPublicKeyHex("corrupted!"), InvalidPayloadError);
	});
});
