import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PROTOCOL_VERSION,
  MAX_FRAME_BYTES,
  parseRequest,
  createResSuccess,
  createResError,
  createRes,
  createPush,
  setModeSchema,
  handshakeServerKeyPayloadSchema,
  handshakeCompletePayloadSchema,
  messageSendPayloadSchema,
  msgAckSchema,
  fileStartPayloadSchema,
  fileChunkPayloadSchema,
  fileEndPayloadSchema,
  fileDownloadPayloadSchema,
} from "../index.ts";

describe("@kripto/protocol", () => {
  it("geçerli bir req zarfını başarıyla ayrıştırır", () => {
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
  });

  it("bozuk JSON veya MAX_FRAME_BYTES üstü çerçeve geldiğinde BAD_FRAME döner", () => {
    const badJson = parseRequest("{bozuk-json");
    assert.equal(badJson.ok, false);
    if (!badJson.ok) {
      assert.equal(badJson.code, "BAD_FRAME");
    }

    const oversized = parseRequest(Buffer.alloc(MAX_FRAME_BYTES + 1, 0x61));
    assert.equal(oversized.ok, false);
    if (!oversized.ok) {
      assert.equal(oversized.code, "BAD_FRAME");
    }
  });

  it("setModeSchema yalnızca INSECURE ve SECURE modlarını kabul eder", () => {
    assert.equal(setModeSchema.safeParse({ mode: "INSECURE" }).success, true);
    assert.equal(setModeSchema.safeParse({ mode: "SECURE" }).success, true);
    assert.equal(setModeSchema.safeParse({ mode: "PLAINTEXT" }).success, false);
  });

  it("el sıkışma şemalarını yöntem kurallarına göre doğrular", () => {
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

  it("message.send ve msg.ack şemalarını doğrular", () => {
    const validMsg = messageSendPayloadSchema.safeParse({
      messageId: "m-101",
      to: null,
      mode: "INSECURE",
      iv: null,
      payload: "Selam",
    });
    assert.equal(validMsg.success, true);

    assert.equal(
      msgAckSchema.safeParse({ messageId: "m-101", to: "client-2" }).success,
      true
    );
    assert.equal(msgAckSchema.safeParse({ messageId: "m-101" }).success, true);
    assert.equal(msgAckSchema.safeParse({ messageId: "" }).success, false);
  });

  it("dosya başlatma, parça, bitiş ve indirme şemalarını doğrular", () => {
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
      fileChunkPayloadSchema.safeParse({
        transferId: "f-1",
        chunkIndex: 0,
        iv: null,
        payload: "AQID",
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
      fileEndPayloadSchema.safeParse({ transferId: "f-1" }).success,
      true
    );
    assert.equal(
      fileDownloadPayloadSchema.safeParse({ transferId: "f-1" }).success,
      true
    );
    assert.equal(fileDownloadPayloadSchema.safeParse({}).success, false);
  });

  it("createResSuccess, createResError, createRes ve createPush zarflarını doğru üretir", () => {
    const okRes = createResSuccess("r1", { accepted: true });
    assert.equal(okRes.kind, "res");
    assert.equal(okRes.ok, true);

    const errRes = createResError("r2", "MODE_MISMATCH", "Güvenli mod gerekli");
    assert.equal(errRes.ok, false);
    assert.equal(errRes.error.code, "MODE_MISMATCH");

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
  });
});