import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { decodeBase64, encodeBase64 } from "../common/bytes.ts";
import {
	computeDeviceFingerprintHex,
	generateDeviceIdentity,
	signFileAuthorship,
	verifyFileAuthorship,
} from "../identity/device-identity.ts";
import {
	buildFileAuthorshipSigningBytes,
	type FileAuthorshipSigningInput,
} from "../../../protocol/src/domains/file-signature.ts";

const BASE: FileAuthorshipSigningInput = {
	transferId: "transfer-1",
	roomId: "room-1",
	from: "client-1",
	fileName: "rapor.pdf",
	mimeType: "application/pdf",
	sizeBytes: 123_456,
	totalChunks: 2,
	sha256: "a".repeat(64),
};

describe("Cihaz kimliği (Faz 3)", () => {
	it("özel anahtar DIŞA AKTARILAMAZ; parmak izi açık anahtarın SHA-256 özetidir", async () => {
		const identity = await generateDeviceIdentity();
		assert.equal(identity.privateKey.extractable, false);
		assert.deepEqual([...identity.privateKey.usages], ["sign"]);
		assert.deepEqual([...identity.publicKey.usages], ["verify"]);
		await assert.rejects(() => crypto.subtle.exportKey("jwk", identity.privateKey));
		await assert.rejects(() => crypto.subtle.exportKey("pkcs8", identity.privateKey));

		const raw = decodeBase64(identity.publicKeyBase64);
		assert.equal(raw.length, 65);
		assert.equal(raw[0], 0x04);
		assert.equal(identity.fingerprintHex, createHash("sha256").update(raw).digest("hex"));
		assert.equal(await computeDeviceFingerprintHex(identity.publicKeyBase64), identity.fingerprintHex);
	});

	it("her cihazın kimliği ve parmak izi farklıdır", async () => {
		const a = await generateDeviceIdentity();
		const b = await generateDeviceIdentity();
		assert.notEqual(a.publicKeyBase64, b.publicKeyBase64);
		assert.notEqual(a.fingerprintHex, b.fingerprintHex);
	});

	it("özel anahtar yapılandırılmış klonlamadan (IndexedDB'ye yazma yolu) sonra da imzalayabilir", async () => {
		const identity = await generateDeviceIdentity();
		const stored = structuredClone(identity.privateKey);
		assert.equal(stored.extractable, false);
		const bytes = buildFileAuthorshipSigningBytes(BASE);
		const signature = await signFileAuthorship(stored, bytes);
		assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, bytes, signature), true);
	});
});

describe("Dosya yazar imzası", () => {
	it("yükleyenin imzası, kendi açık anahtarıyla doğrulanır (64 bayt P1363, Base64)", async () => {
		const identity = await generateDeviceIdentity();
		const bytes = buildFileAuthorshipSigningBytes(BASE);
		const signature = await signFileAuthorship(identity.privateKey, bytes);
		assert.equal(decodeBase64(signature).length, 64);
		assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, bytes, signature), true);
	});

	it("imzalanan alanlardan herhangi birinin değişmesi imzayı geçersiz kılar", async () => {
		const identity = await generateDeviceIdentity();
		const signature = await signFileAuthorship(identity.privateKey, buildFileAuthorshipSigningBytes(BASE));

		const changes: Array<[string, Partial<FileAuthorshipSigningInput>]> = [
			["transferId", { transferId: "transfer-2" }],
			["roomId", { roomId: "room-2" }],
			["from", { from: "client-2" }],
			["fileName", { fileName: "rapor.pdf.exe" }],
			["mimeType", { mimeType: "application/x-msdownload" }],
			["sizeBytes", { sizeBytes: BASE.sizeBytes + 1 }],
			["totalChunks", { totalChunks: BASE.totalChunks + 1 }],
			["sha256", { sha256: "b".repeat(64) }],
		];
		for (const [name, change] of changes) {
			const forged = buildFileAuthorshipSigningBytes({ ...BASE, ...change });
			assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, forged, signature), false, name);
		}
	});

	it("protokolün normalleştirmesi korunur: SHA-256 büyük/küçük harf ve boş/yok roomId aynı imzayı doğrular", async () => {
		const identity = await generateDeviceIdentity();
		const signature = await signFileAuthorship(identity.privateKey, buildFileAuthorshipSigningBytes(BASE));
		const upper = buildFileAuthorshipSigningBytes({ ...BASE, sha256: BASE.sha256.toUpperCase() });
		assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, upper, signature), true);

		const noRoom = { ...BASE, roomId: null };
		const noRoomSignature = await signFileAuthorship(identity.privateKey, buildFileAuthorshipSigningBytes(noRoom));
		for (const roomId of [null, undefined, ""]) {
			const bytes = buildFileAuthorshipSigningBytes({ ...BASE, roomId });
			assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, bytes, noRoomSignature), true);
		}
	});

	it("imzanın HER bitini çevirmek, başka cihazın anahtarı ve biçimsiz girdiler reddedilir", async () => {
		const identity = await generateDeviceIdentity();
		const other = await generateDeviceIdentity();
		const bytes = buildFileAuthorshipSigningBytes(BASE);
		const signature = decodeBase64(await signFileAuthorship(identity.privateKey, bytes));

		for (let byte = 0; byte < signature.length; byte += 1) {
			for (let bit = 0; bit < 8; bit += 1) {
				const tampered = Uint8Array.from(signature);
				tampered[byte] = (tampered[byte] as number) ^ (1 << bit);
				assert.equal(
					await verifyFileAuthorship(identity.publicKeyBase64, bytes, encodeBase64(tampered)),
					false,
				);
			}
		}

		const good = encodeBase64(signature);
		assert.equal(await verifyFileAuthorship(other.publicKeyBase64, bytes, good), false);
		assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, bytes, ""), false);
		assert.equal(await verifyFileAuthorship(identity.publicKeyBase64, bytes, "%%%"), false);
		assert.equal(await verifyFileAuthorship("%%%", bytes, good), false);
		assert.equal(await verifyFileAuthorship(encodeBase64(new Uint8Array(65)), bytes, good), false);
	});
});
