import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PROTOCOL_VERSION,
  MAX_FRAME_BYTES,
  ERROR_CODES,
  parseRequest,
  createResSuccess,
  createResError,
  createRes,
  createPush,
  resEnvelopeSchema,
  pushEnvelopeSchema,
  decodeBase64Strict,
  seqSchema,
  nonce12Base64Schema,
  nonce32Base64Schema,
  signature64Base64Schema,
  publicKey65Base64Schema,
  AAD_DOMAIN,
  buildMessageAadString,
  buildMessageAad,
  buildFileChunkAadString,
  buildFileChunkAad,
  FILE_SIGNATURE_DOMAIN,
  buildFileAuthorshipSigningString,
  buildFileAuthorshipSigningBytes,
  CERTIFICATE_SIGNING_DOMAIN,
  HANDSHAKE_TRANSCRIPT_DOMAIN,
  buildCertificateSigningString,
  buildCertificateSigningBytes,
  buildHandshakeTranscriptString,
  buildHandshakeTranscriptBytes,
  setModeSchema,
  sessionProfilePayloadSchema,
  clientSummarySchema,
  canonicalCertificateSchema,
  buildHkdfInfo,
  handshakeServerKeyPayloadSchema,
  handshakeCompletePayloadSchema,
  handshakeServerKeyResponseSchema,
  handshakeCompleteResponseSchema,
  roomCreatePayloadSchema,
  roomUpdatePayloadSchema,
  roomJoinPayloadSchema,
  roomLeavePayloadSchema,
  roomDestroyPayloadSchema,
  roomCodeCreatePayloadSchema,
  roomCodeRevokePayloadSchema,
  roomKickPayloadSchema,
  roomBanPayloadSchema,
  roomSummarySchema,
  roomMemberSchema,
  messageSendPayloadSchema,
  msgAckSchema,
  chatHistoryPayloadSchema,
  chatHistoryWireMessageSchema,
  chatHistoryWireTransferSchema,
  fileStartPayloadSchema,
  fileChunkPayloadSchema,
  fileEndPayloadSchema,
  fileDownloadPayloadSchema,
  fileCancelPayloadSchema,
} from "../index.ts";

const VALID_NONCE_12 = Buffer.alloc(12, 0x11).toString("base64");
const VALID_NONCE_32 = Buffer.alloc(32, 0x22).toString("base64");
const VALID_SERVER_NONCE_32 = Buffer.alloc(32, 0x33).toString("base64");
const VALID_SIG_64 = Buffer.alloc(64, 0x44).toString("base64");
const VALID_PUBKEY_65 = Buffer.concat([
  Buffer.from([0x04]),
  Buffer.alloc(64, 0x55),
]).toString("base64");
const INVALID_PREFIX_PUBKEY_65 = Buffer.concat([
  Buffer.from([0x02]),
  Buffer.alloc(64, 0x55),
]).toString("base64");

const SAMPLE_CERT = {
  version: 1 as const,
  subjectId: "kripto-server-dev-1",
  role: "server" as const,
  publicKeyBase64: VALID_PUBKEY_65,
  issuedAt: 1_767_225_600_000,
  expiresAt: 2_082_758_400_000,
  issuer: "Kripto Dev Root CA",
  signatureBase64: VALID_SIG_64,
};

describe("@kripto/protocol", () => {
  it("parses a valid req envelope", () => {
    const raw = JSON.stringify({
      v: PROTOCOL_VERSION,
      kind: "req",
      id: "r1",
      type: "message.send",
      ts: Date.now(),
      data: {
        messageId: "m-1",
        to: "client-2",
        mode: "INSECURE",
        nonce: null,
        payload: "Merhaba",
      },
    });

    const result = parseRequest(raw);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.envelope.id, "r1");
      assert.equal(result.envelope.type, "message.send");
    }

    const asBytes = new TextEncoder().encode(raw);
    const bytesResult = parseRequest(asBytes);
    assert.equal(bytesResult.ok, true);
    if (bytesResult.ok) {
      assert.equal(bytesResult.envelope.id, "r1");
    }
  });

  it("returns BAD_FRAME for malformed JSON or frames exceeding MAX_FRAME_BYTES", () => {
    const badJson = parseRequest("{bozuk-json");
    assert.equal(badJson.ok, false);
    if (!badJson.ok) {
      assert.equal(badJson.code, "BAD_FRAME");
    }

    const oversized = parseRequest(new Uint8Array(MAX_FRAME_BYTES + 1).fill(0x61));
    assert.equal(oversized.ok, false);
    if (!oversized.ok) {
      assert.equal(oversized.code, "BAD_FRAME");
    }

    const multiByte = "ğ".repeat(Math.floor(MAX_FRAME_BYTES / 2) + 1);
    const oversizedString = parseRequest(multiByte);
    assert.equal(oversizedString.ok, false);
    if (!oversizedString.ok) {
      assert.equal(oversizedString.code, "BAD_FRAME");
    }
  });

  it("validates strict Base64 primitives and seq schema", () => {
    assert.equal(decodeBase64Strict(VALID_NONCE_12)?.byteLength, 12);
    assert.equal(decodeBase64Strict(VALID_NONCE_32)?.byteLength, 32);
    assert.equal(decodeBase64Strict(VALID_SIG_64)?.byteLength, 64);
    assert.equal(decodeBase64Strict(VALID_PUBKEY_65)?.byteLength, 65);
    assert.equal(decodeBase64Strict("not-base64!"), null);
    assert.equal(decodeBase64Strict(""), null);

    // Non-canonical trailing padding bits must be rejected
    assert.equal(decodeBase64Strict("AB=="), null);

    assert.equal(nonce12Base64Schema.safeParse(VALID_NONCE_12).success, true);
    assert.equal(
      nonce12Base64Schema.safeParse(Buffer.alloc(16, 1).toString("base64")).success,
      false,
    );

    assert.equal(nonce32Base64Schema.safeParse(VALID_NONCE_32).success, true);
    assert.equal(nonce32Base64Schema.safeParse(VALID_NONCE_12).success, false);
    assert.equal(
      nonce32Base64Schema.safeParse(Buffer.alloc(31, 1).toString("base64")).success,
      false,
    );

    assert.equal(signature64Base64Schema.safeParse(VALID_SIG_64).success, true);
    assert.equal(
      signature64Base64Schema.safeParse(Buffer.alloc(63, 1).toString("base64")).success,
      false,
    );

    assert.equal(publicKey65Base64Schema.safeParse(VALID_PUBKEY_65).success, true);
    assert.equal(
      publicKey65Base64Schema.safeParse(INVALID_PREFIX_PUBKEY_65).success,
      false,
    );
    assert.equal(
      publicKey65Base64Schema.safeParse(Buffer.alloc(64, 0x04).toString("base64")).success,
      false,
    );

    assert.equal(seqSchema.safeParse(0).success, true);
    assert.equal(seqSchema.safeParse(42).success, true);
    assert.equal(seqSchema.safeParse(-1).success, false);
    assert.equal(seqSchema.safeParse(1.5).success, false);
  });

  it("builds canonical AAD bytes for messages and file chunks with seq", () => {
    const roomAad = buildMessageAadString({
      messageId: "m-ğ1",
      roomId: "oda-1",
      from: "client-a",
      mode: "SECURE",
      seq: 0,
    });
    assert.equal(
      roomAad,
      `["${AAD_DOMAIN}","message",1,"m-ğ1","oda-1","client-a","SECURE",0]`,
    );

    const decoded = new TextDecoder().decode(
      buildMessageAad({
        messageId: "m-ğ1",
        roomId: "oda-1",
        from: "client-a",
        mode: "SECURE",
        seq: 0,
      }),
    );
    assert.equal(decoded, roomAad);

    const directNull = buildMessageAadString({
      messageId: "m-2",
      roomId: null,
      from: "client-a",
      mode: "SECURE",
      seq: 3,
    });
    const directUndef = buildMessageAadString({
      messageId: "m-2",
      from: "client-a",
      mode: "SECURE",
      seq: 3,
    });
    const directEmpty = buildMessageAadString({
      messageId: "m-2",
      roomId: "",
      from: "client-a",
      mode: "SECURE",
      seq: 3,
    });
    assert.equal(directNull, directUndef);
    assert.equal(directNull, directEmpty);
    assert.notEqual(
      directNull,
      buildMessageAadString({
        messageId: "m-2",
        roomId: "",
        from: "client-a",
        mode: "SECURE",
        seq: 4,
      }),
    );

    const chunkAad = buildFileChunkAadString({
      transferId: "t-1",
      chunkIndex: 0,
      roomId: null,
      seq: 7,
    });
    assert.equal(
      chunkAad,
      `["${AAD_DOMAIN}","file.chunk",1,"t-1",0,"",7]`,
    );
    assert.equal(
      new TextDecoder().decode(
        buildFileChunkAad({
          transferId: "t-1",
          chunkIndex: 0,
          roomId: undefined,
          seq: 7,
        }),
      ),
      chunkAad,
    );

    assert.throws(() =>
      buildMessageAadString({
        messageId: "m-bad",
        from: "c-1",
        mode: "SECURE",
        seq: -1,
      }),
    );
    assert.throws(() =>
      buildFileChunkAadString({
        transferId: "t-bad",
        chunkIndex: -1,
        seq: 0,
      }),
    );
  });

  it("builds canonical certificate, handshake transcript, and file authorship signing bytes", () => {
    const { signatureBase64: _unused, ...certBody } = SAMPLE_CERT;
    const certStr = buildCertificateSigningString(certBody);
    assert.equal(
      certStr,
      `["${CERTIFICATE_SIGNING_DOMAIN}",1,"kripto-server-dev-1","server","${VALID_PUBKEY_65}",1767225600000,2082758400000,"Kripto Dev Root CA"]`,
    );
    assert.equal(
      new TextDecoder().decode(buildCertificateSigningBytes(certBody)),
      certStr,
    );

    const transcriptStr = buildHandshakeTranscriptString({
      method: "ECDH",
      clientId: "client-1",
      clientNonce: VALID_NONCE_32,
      serverNonce: VALID_SERVER_NONCE_32,
      serverPublicKeyBase64: VALID_PUBKEY_65,
      clientPayloadBase64: "AQIDBA==",
      serverCertSignatureBase64: SAMPLE_CERT.signatureBase64,
    });
    assert.equal(
      transcriptStr,
      `["${HANDSHAKE_TRANSCRIPT_DOMAIN}",1,"ECDH","client-1","${VALID_NONCE_32}","${VALID_SERVER_NONCE_32}","${VALID_PUBKEY_65}","AQIDBA==","${SAMPLE_CERT.signatureBase64}"]`,
    );
    assert.equal(
      new TextDecoder().decode(
        buildHandshakeTranscriptBytes({
          method: "ECDH",
          clientId: "client-1",
          clientNonce: VALID_NONCE_32,
          serverNonce: VALID_SERVER_NONCE_32,
          serverPublicKeyBase64: VALID_PUBKEY_65,
          clientPayloadBase64: "AQIDBA==",
          serverCertSignatureBase64: SAMPLE_CERT.signatureBase64,
        }),
      ),
      transcriptStr,
    );

    const fileSigUpper = buildFileAuthorshipSigningString({
      transferId: "f-1",
      roomId: null,
      from: "client-a",
      fileName: "rapor-şğ.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      totalChunks: 1,
      sha256: "AB".repeat(32),
    });
    const fileSigLower = buildFileAuthorshipSigningString({
      transferId: "f-1",
      roomId: "",
      from: "client-a",
      fileName: "rapor-şğ.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      totalChunks: 1,
      sha256: "ab".repeat(32),
    });
    assert.equal(fileSigUpper, fileSigLower);
    assert.equal(
      fileSigLower,
      `["${FILE_SIGNATURE_DOMAIN}",1,"f-1","","client-a","rapor-şğ.pdf","application/pdf",2048,1,"${"ab".repeat(32)}"]`,
    );
    assert.equal(
      new TextDecoder().decode(
        buildFileAuthorshipSigningBytes({
          transferId: "f-1",
          roomId: undefined,
          from: "client-a",
          fileName: "rapor-şğ.pdf",
          mimeType: "application/pdf",
          sizeBytes: 2048,
          totalChunks: 1,
          sha256: "ab".repeat(32),
        }),
      ),
      fileSigLower,
    );
  });

  it("setModeSchema accepts only INSECURE and SECURE modes", () => {
    assert.equal(setModeSchema.safeParse({ mode: "INSECURE" }).success, true);
    assert.equal(setModeSchema.safeParse({ mode: "SECURE" }).success, true);
    assert.equal(setModeSchema.safeParse({ mode: "PLAINTEXT" }).success, false);
  });

  it("validates handshake schemas with required nonces, certificate, and transcript signature", () => {
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({
        method: "KYBER-768",
        clientNonce: VALID_NONCE_32,
      }).success,
      true,
    );
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({ method: "KYBER-768" }).success,
      false,
    );
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({
        method: "ECDH",
        clientNonce: VALID_NONCE_32,
      }).success,
      false,
    );

    assert.equal(
      handshakeCompletePayloadSchema.safeParse({
        method: "DH-2048",
        clientPayload: "AQIDBA==",
        clientNonce: VALID_NONCE_32,
      }).success,
      true,
    );
    assert.equal(
      handshakeCompletePayloadSchema.safeParse({
        method: "DH-2048",
        clientPayload: "AQIDBA==",
      }).success,
      false,
    );
    assert.equal(
      handshakeCompletePayloadSchema.safeParse({
        method: "KYBER-768",
        clientPayload: "",
        clientNonce: VALID_NONCE_32,
      }).success,
      false,
    );

    assert.equal(
      handshakeServerKeyResponseSchema.safeParse({
        method: "RSA-2048",
        serverPublicKey: "AQIDBA==",
        keyGenMs: 1.2,
        serverNonce: VALID_SERVER_NONCE_32,
        serverCert: SAMPLE_CERT,
      }).success,
      true,
    );
    assert.equal(
      handshakeServerKeyResponseSchema.safeParse({
        method: "RSA-2048",
        serverPublicKey: "AQIDBA==",
        keyGenMs: 1.2,
      }).success,
      false,
    );

    assert.equal(
      handshakeCompleteResponseSchema.safeParse({
        method: "ECDH",
        serverPayload: VALID_PUBKEY_65,
        keyGenMs: 0.5,
        exchangeMs: 0.4,
        packetBytes: 130,
        serverNonce: VALID_SERVER_NONCE_32,
        serverCert: SAMPLE_CERT,
        transcriptSignature: VALID_SIG_64,
      }).success,
      true,
    );
    assert.equal(
      handshakeCompleteResponseSchema.safeParse({
        method: "ECDH",
        serverPayload: VALID_PUBKEY_65,
        keyGenMs: 0.5,
        exchangeMs: 0.4,
        packetBytes: 130,
        serverNonce: VALID_SERVER_NONCE_32,
        serverCert: SAMPLE_CERT,
      }).success,
      false,
    );
  });

  it("validates message.send, msg.ack, and chat.history schemas with GCM nonce and seq", () => {
    const validPlain = messageSendPayloadSchema.safeParse({
      messageId: "m-101",
      to: null,
      mode: "INSECURE",
      nonce: null,
      payload: "Selam",
    });
    assert.equal(validPlain.success, true);

    const roomMsg = messageSendPayloadSchema.safeParse({
      messageId: "m-102",
      roomId: "genel-sohbet",
      to: null,
      mode: "SECURE",
      aesEngine: "LIBRARY",
      nonce: VALID_NONCE_12,
      seq: 0,
      payload: "BBBB",
      mac: "Q01BQw==", // stripped by zod
      senderPublicKeyBase64: "UHVibGljS2V5",
      signature: "U2lnbmF0dXJl",
    });
    assert.equal(roomMsg.success, true);
    if (roomMsg.success) {
      assert.equal("mac" in roomMsg.data, false);
      assert.equal(roomMsg.data.seq, 0);
    }

    assert.equal(
      chatHistoryWireMessageSchema.safeParse({
        id: "m-1",
        roomId: "genel",
        from: "c-1",
        fromName: "Yiğit",
        mode: "SECURE",
        nonce: VALID_NONCE_12,
        seq: 5,
        payload: "AQID",
        timestamp: Date.now(),
        status: "sent",
      }).success,
      true,
    );

    assert.equal(
      chatHistoryWireTransferSchema.safeParse({
        transferId: "f-1",
        roomId: "genel",
        from: "c-1",
        fromName: "Yiğit",
        fileName: "rapor.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
        totalChunks: 1,
        sha256: "a".repeat(64),
        mode: "SECURE",
        senderPublicKeyBase64: VALID_PUBKEY_65,
        authorSignatureBase64: VALID_SIG_64,
        timestamp: Date.now(),
      }).success,
      true,
    );

    assert.equal(
      msgAckSchema.safeParse({ messageId: "m-101", to: "client-2" }).success,
      true,
    );
    assert.equal(msgAckSchema.safeParse({ messageId: "m-101" }).success, true);
    assert.equal(msgAckSchema.safeParse({ messageId: "" }).success, false);

    assert.equal(
      chatHistoryPayloadSchema.safeParse({
        roomId: "genel",
        limit: 30,
        beforeTimestamp: null,
        beforeId: null,
      }).success,
      true,
    );
    assert.equal(chatHistoryPayloadSchema.safeParse({ roomId: "" }).success, false);
  });

  it("validates file start, chunk, end, download, and cancel schemas", () => {
    const invalidFile = fileStartPayloadSchema.safeParse({
      transferId: "f-1",
      fileName: "rapor.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024,
      totalChunks: 1,
      sha256: "kisa-hash",
      mode: "SECURE",
    });
    assert.equal(invalidFile.success, false);

    assert.equal(
      fileStartPayloadSchema.safeParse({
        transferId: "f-2",
        roomId: "room-1",
        fileName: "rapor.pdf",
        mimeType: "application/pdf",
        description: "Ders raporu",
        sizeBytes: 1024,
        totalChunks: 1,
        sha256: "a".repeat(64),
        mode: "SECURE",
        aesEngine: "MANUAL",
      }).success,
      true,
    );

    const insecureChunk = fileChunkPayloadSchema.safeParse({
      transferId: "f-1",
      roomId: "room-1",
      chunkIndex: 0,
      nonce: null,
      payload: "AQID",
      mac: "TUFDMQ==",
    });
    assert.equal(insecureChunk.success, true);
    if (insecureChunk.success) {
      assert.equal("mac" in insecureChunk.data, false);
    }

    assert.equal(
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        roomId: "room-1",
        chunkIndex: 0,
        nonce: VALID_NONCE_12,
        seq: 1,
        payload: "AQID",
      }).success,
      true,
    );
    assert.equal(
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        chunkIndex: 0,
        nonce: VALID_NONCE_12,
        payload: "AQID",
      }).success,
      false,
    );
    assert.equal(
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        chunkIndex: 0,
        nonce: null,
        seq: 0,
        payload: "AQID",
      }).success,
      false,
    );
    assert.equal(
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        chunkIndex: -1,
        nonce: null,
        payload: "AQID",
      }).success,
      false,
    );

    assert.equal(
      fileEndPayloadSchema.safeParse({
        transferId: "f-1",
        roomId: "room-1",
        senderPublicKeyBase64: VALID_PUBKEY_65,
        authorSignatureBase64: VALID_SIG_64,
      }).success,
      true,
    );
    assert.equal(
      fileEndPayloadSchema.safeParse({
        transferId: "f-1",
        roomId: "room-1",
      }).success,
      false,
    );
    assert.equal(
      fileEndPayloadSchema.safeParse({
        transferId: "f-1",
        senderPublicKeyBase64: INVALID_PREFIX_PUBKEY_65,
        authorSignatureBase64: VALID_SIG_64,
      }).success,
      false,
    );
    assert.equal(
      fileDownloadPayloadSchema.safeParse({ transferId: "f-1", roomId: "room-1" }).success,
      true,
    );
    assert.equal(fileDownloadPayloadSchema.safeParse({}).success, false);
    assert.equal(
      fileCancelPayloadSchema.safeParse({ transferId: "f-1", roomId: "room-1" }).success,
      true,
    );
  });

  it("validates room, session profile, and security schemas", () => {
    assert.equal(
      sessionProfilePayloadSchema.safeParse({
        displayName: "Yiğit",
        avatarUrl: "data:image/png;base64,AAAA",
        publicKeyBase64: VALID_PUBKEY_65,
      }).success,
      true,
    );
    assert.equal(
      clientSummarySchema.safeParse({
        clientId: "c-1",
        name: "Yiğit",
        secure: true,
        method: "ECDH",
        publicKeyBase64: VALID_PUBKEY_65,
      }).success,
      true,
    );
    assert.equal(
      clientSummarySchema.safeParse({
        clientId: "c-1",
        name: "Yiğit",
        secure: false,
        method: null,
      }).success,
      true,
    );

    assert.equal(
      roomCreatePayloadSchema.safeParse({
        id: "genel",
        name: "Genel Oda",
        description: "",
        visibility: "public",
        mode: "SECURE",
        banner: "indigo",
        ttlMs: null,
      }).success,
      true,
    );
    assert.equal(
      roomUpdatePayloadSchema.safeParse({
        roomId: "genel",
        bannerImageUrl: null,
        mode: "INSECURE",
      }).success,
      true,
    );
    assert.equal(roomJoinPayloadSchema.safeParse({ roomId: "genel" }).success, true);
    assert.equal(roomJoinPayloadSchema.safeParse({ joinCode: "482910" }).success, true);
    assert.equal(roomJoinPayloadSchema.safeParse({}).success, false);
    assert.equal(roomLeavePayloadSchema.safeParse({ roomId: "genel" }).success, true);
    assert.equal(
      roomDestroyPayloadSchema.safeParse({ roomId: "genel", reason: null }).success,
      true,
    );
    assert.equal(
      roomCodeCreatePayloadSchema.safeParse({ roomId: "genel", ttlMs: 60_000 }).success,
      true,
    );
    assert.equal(
      roomCodeRevokePayloadSchema.safeParse({ roomId: "genel", codeId: "code-1" }).success,
      true,
    );
    assert.equal(
      roomKickPayloadSchema.safeParse({ roomId: "genel", clientId: "c-2" }).success,
      true,
    );
    assert.equal(
      roomBanPayloadSchema.safeParse({ roomId: "genel", clientId: "c-2" }).success,
      true,
    );

    assert.equal(
      roomSummarySchema.safeParse({
        id: "genel",
        name: "Genel",
        visibility: "public",
        mode: "SECURE",
        ownerId: "c-1",
        bannedClientIds: [],
        memberCount: 1,
        createdAt: Date.now(),
      }).success,
      true,
    );
    assert.equal(
      roomMemberSchema.safeParse({
        clientId: "c-1",
        name: "Yiğit",
        secure: true,
        method: "KYBER-768",
        online: true,
        publicKeyBase64: VALID_PUBKEY_65,
      }).success,
      true,
    );

    assert.equal(canonicalCertificateSchema.safeParse(SAMPLE_CERT).success, true);
    assert.equal(buildHkdfInfo("ECDH", "client-1"), "kripto-v1:enc:ECDH:client-1");
    assert.ok(ERROR_CODES.includes("DECRYPT_FAILED"));
    assert.ok(ERROR_CODES.includes("INVALID_CERT"));
    assert.ok(ERROR_CODES.includes("INVALID_SIGNATURE"));
    // Reserved for backwards compatibility; never emitted by GCM paths
    assert.ok(ERROR_CODES.includes("MAC_MISMATCH"));
    assert.ok(ERROR_CODES.includes("AUTH_REQUIRED"));
  });

  it("creates createResSuccess, createResError, createRes, and createPush envelopes", () => {
    const okRes = createResSuccess("r1", { accepted: true });
    assert.equal(okRes.kind, "res");
    assert.equal(okRes.ok, true);
    assert.equal(resEnvelopeSchema.safeParse(okRes).success, true);

    const errRes = createResError("r2", "MODE_MISMATCH", "Güvenli mod gerekli");
    assert.equal(errRes.ok, false);
    assert.equal(errRes.error.code, "MODE_MISMATCH");
    assert.equal(resEnvelopeSchema.safeParse(errRes).success, true);

    const unifiedOk = createRes("r3", true, { mode: "SECURE" });
    assert.equal(unifiedOk.ok, true);
    if (unifiedOk.ok) {
      assert.deepEqual(unifiedOk.data, { mode: "SECURE" });
    }

    const unifiedEmpty = createRes("r4", true);
    assert.equal(unifiedEmpty.ok, true);
    if (unifiedEmpty.ok) {
      assert.deepEqual(unifiedEmpty.data, {});
    }

    const unifiedErr = createRes("r5", false, undefined, {
      code: "TARGET_NOT_FOUND",
      message: "Hedef istemci bulunamadı",
    });
    assert.equal(unifiedErr.ok, false);
    if (!unifiedErr.ok) {
      assert.equal(unifiedErr.error.code, "TARGET_NOT_FOUND");
    }

    const push = createPush("clients.list", { clients: [] });
    assert.equal(push.kind, "push");
    assert.equal(push.type, "clients.list");
    assert.equal(pushEnvelopeSchema.safeParse(push).success, true);
  });

  it("enforces SECURE/INSECURE nonce and seq consistency and parseRequest limits", () => {
    assert.equal(
      messageSendPayloadSchema.safeParse({
        messageId: "m-sec-no-nonce",
        mode: "SECURE",
        nonce: null,
        seq: 0,
        payload: "AAAA",
      }).success,
      false,
    );
    assert.equal(
      messageSendPayloadSchema.safeParse({
        messageId: "m-sec-no-seq",
        mode: "SECURE",
        nonce: VALID_NONCE_12,
        payload: "AAAA",
      }).success,
      false,
    );
    assert.equal(
      messageSendPayloadSchema.safeParse({
        messageId: "m-plain-with-nonce",
        mode: "INSECURE",
        nonce: VALID_NONCE_12,
        payload: "Selam",
      }).success,
      false,
    );
    assert.equal(
      messageSendPayloadSchema.safeParse({
        messageId: "m-plain-with-seq",
        mode: "INSECURE",
        nonce: null,
        seq: 0,
        payload: "Selam",
      }).success,
      false,
    );

    const invalidUtf8 = parseRequest(new Uint8Array([0xff, 0xfe, 0xfd]));
    assert.equal(invalidUtf8.ok, false);
    if (!invalidUtf8.ok) {
      assert.equal(invalidUtf8.code, "BAD_FRAME");
    }

    const customLimit = parseRequest('{"a":"1234567890"}', 10);
    assert.equal(customLimit.ok, false);
    if (!customLimit.ok) {
      assert.equal(customLimit.code, "BAD_FRAME");
    }
  });
});
