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
  setModeSchema,
  sessionProfilePayloadSchema,
  clientSummarySchema,
  canonicalCertificateSchema,
  buildHkdfInfo,
  handshakeServerKeyPayloadSchema,
  handshakeCompletePayloadSchema,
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
  fileStartPayloadSchema,
  fileChunkPayloadSchema,
  fileEndPayloadSchema,
  fileDownloadPayloadSchema,
  fileCancelPayloadSchema,
} from "../index.ts";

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
        iv: null,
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

    // Multi-byte UTF-8 string check via TextEncoder
    const multiByte = "ğ".repeat(Math.floor(MAX_FRAME_BYTES / 2) + 1);
    const oversizedString = parseRequest(multiByte);
    assert.equal(oversizedString.ok, false);
    if (!oversizedString.ok) {
      assert.equal(oversizedString.code, "BAD_FRAME");
    }
  });

  it("setModeSchema accepts only INSECURE and SECURE modes", () => {
    assert.equal(setModeSchema.safeParse({ mode: "INSECURE" }).success, true);
    assert.equal(setModeSchema.safeParse({ mode: "SECURE" }).success, true);
    assert.equal(setModeSchema.safeParse({ mode: "PLAINTEXT" }).success, false);
  });

  it("validates handshake schemas against method-specific rules", () => {
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({ method: "KYBER-768" }).success,
      true
    );
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({ method: "ECDH" }).success,
      false
    );

    assert.equal(
      handshakeCompletePayloadSchema.safeParse({
        method: "DH-2048",
        clientPayload: "AQIDBA==",
      }).success,
      true
    );
    assert.equal(
      handshakeCompletePayloadSchema.safeParse({
        method: "KYBER-768",
        clientPayload: "",
      }).success,
      false
    );
  });

  it("validates message.send, msg.ack, and chat.history schemas", () => {
    const validMsg = messageSendPayloadSchema.safeParse({
      messageId: "m-101",
      to: null,
      mode: "INSECURE",
      iv: null,
      payload: "Selam",
    });
    assert.equal(validMsg.success, true);

    const roomMsg = messageSendPayloadSchema.safeParse({
      messageId: "m-102",
      roomId: "genel-sohbet",
      to: null,
      mode: "SECURE",
      aesEngine: "LIBRARY",
      iv: "AAAAAAAAAAAAAAAAAAAAAA==",
      payload: "BBBB",
      mac: "Q01BQw==",
      senderPublicKeyBase64: "UHVibGljS2V5",
      signature: "U2lnbmF0dXJl",
    });
    assert.equal(roomMsg.success, true);

    assert.equal(
      msgAckSchema.safeParse({ messageId: "m-101", to: "client-2" }).success,
      true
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
      true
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
      true
    );

    assert.equal(
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        roomId: "room-1",
        chunkIndex: 0,
        iv: null,
        payload: "AQID",
        mac: "TUFDMQ==",
      }).success,
      true
    );
    assert.equal(
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        chunkIndex: -1,
        iv: null,
        payload: "AQID",
      }).success,
      false
    );

    assert.equal(
      fileEndPayloadSchema.safeParse({
        transferId: "f-1",
        roomId: "room-1",
        senderPublicKeyBase64: "UHVibGlj",
        authorSignatureBase64: "U2ln",
      }).success,
      true
    );
    assert.equal(
      fileDownloadPayloadSchema.safeParse({ transferId: "f-1", roomId: "room-1" }).success,
      true
    );
    assert.equal(fileDownloadPayloadSchema.safeParse({}).success, false);
    assert.equal(
      fileCancelPayloadSchema.safeParse({ transferId: "f-1", roomId: "room-1" }).success,
      true
    );
  });

  it("validates room, session profile, and security schemas", () => {
    assert.equal(
      sessionProfilePayloadSchema.safeParse({
        displayName: "Yiğit",
        avatarUrl: "data:image/png;base64,AAAA",
      }).success,
      true
    );
    assert.equal(
      clientSummarySchema.safeParse({
        clientId: "c-1",
        name: "Yiğit",
        secure: true,
        method: "ECDH",
      }).success,
      true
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
      true
    );
    assert.equal(
      roomUpdatePayloadSchema.safeParse({
        roomId: "genel",
        bannerImageUrl: null,
        mode: "INSECURE",
      }).success,
      true
    );
    assert.equal(roomJoinPayloadSchema.safeParse({ roomId: "genel" }).success, true);
    assert.equal(roomJoinPayloadSchema.safeParse({ joinCode: "482910" }).success, true);
    assert.equal(roomJoinPayloadSchema.safeParse({}).success, false);
    assert.equal(roomLeavePayloadSchema.safeParse({ roomId: "genel" }).success, true);
    assert.equal(
      roomDestroyPayloadSchema.safeParse({ roomId: "genel", reason: null }).success,
      true
    );
    assert.equal(
      roomCodeCreatePayloadSchema.safeParse({ roomId: "genel", ttlMs: 60_000 }).success,
      true
    );
    assert.equal(
      roomCodeRevokePayloadSchema.safeParse({ roomId: "genel", codeId: "code-1" }).success,
      true
    );
    assert.equal(
      roomKickPayloadSchema.safeParse({ roomId: "genel", clientId: "c-2" }).success,
      true
    );
    assert.equal(
      roomBanPayloadSchema.safeParse({ roomId: "genel", clientId: "c-2" }).success,
      true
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
      true
    );
    assert.equal(
      roomMemberSchema.safeParse({
        clientId: "c-1",
        name: "Yiğit",
        secure: true,
        method: "KYBER-768",
        online: true,
      }).success,
      true
    );

    const cert = {
      version: 1 as const,
      subjectId: "kripto-relay-server",
      role: "server" as const,
      publicKeyBase64: "U1BLSUtleQ==",
      issuedAt: 1_700_000_000_000,
      expiresAt: 1_800_000_000_000,
      issuer: "kripto-root-ca",
      signatureBase64: "Q0FTaWc=",
    };
    assert.equal(canonicalCertificateSchema.safeParse(cert).success, true);
    assert.equal(
      handshakeCompleteResponseSchema.safeParse({
        method: "ECDH",
        serverPayload: "AQID",
        keyGenMs: 0.5,
        exchangeMs: 0.4,
        packetBytes: 130,
        serverNonce: "bm9uY2U=",
        serverCert: cert,
        transcriptSignature: "dHNpZw==",
      }).success,
      true
    );
    assert.equal(
      buildHkdfInfo("enc", "ECDH", "client-1"),
      "kripto-v1:enc:ECDH:client-1"
    );
    assert.ok(ERROR_CODES.includes("ROOM_NOT_FOUND"));
    assert.ok(ERROR_CODES.includes("INVALID_JOIN_CODE"));
    assert.ok(ERROR_CODES.includes("FORBIDDEN"));
    assert.ok(ERROR_CODES.includes("BANNED"));
    assert.ok(ERROR_CODES.includes("INVALID_CERT"));
    assert.ok(ERROR_CODES.includes("MAC_MISMATCH"));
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

  it("enforces SECURE/INSECURE IV consistency and parseRequest size/UTF-8 limits", () => {
    assert.equal(
      messageSendPayloadSchema.safeParse({
        messageId: "m-sec-no-iv",
        mode: "SECURE",
        iv: null,
        payload: "AAAA",
      }).success,
      false,
    );
    assert.equal(
      messageSendPayloadSchema.safeParse({
        messageId: "m-plain-with-iv",
        mode: "INSECURE",
        iv: "AAAAAAAAAAAAAAAAAAAAAA==",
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
