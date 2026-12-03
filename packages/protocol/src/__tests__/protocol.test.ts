import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PROTOCOL_VERSION,
  parseRequest,
  createResSuccess,
  createResError,
  createPush,
  handshakeServerKeyPayloadSchema,
  messageSendPayloadSchema,
  fileStartPayloadSchema,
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

  it("bozuk JSON geldiğinde BAD_FRAME döner", () => {
    const result = parseRequest("{bozuk-json");
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "BAD_FRAME");
    }
  });

  it("handshake.server-key sadece RSA-2048 ve KYBER-768 kabul eder", () => {
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({ method: "KYBER-768" }).success,
      true
    );
    assert.equal(
      handshakeServerKeyPayloadSchema.safeParse({ method: "ECDH" }).success,
      false
    );
  });

  it("message.send ve file.start şemalarını doğrular", () => {
    const validMsg = messageSendPayloadSchema.safeParse({
      messageId: "m-101",
      to: null,
      mode: "INSECURE",
      iv: null,
      payload: "Selam",
    });
    assert.equal(validMsg.success, true);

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
  });

  it("res ve push zarflarını doğru formatta üretir", () => {
    const okRes = createResSuccess("r1", { accepted: true });
    assert.equal(okRes.kind, "res");
    assert.equal(okRes.ok, true);

    const errRes = createResError("r2", "MODE_MISMATCH", "Güvenli mod gerekli");
    assert.equal(errRes.ok, false);
    assert.equal(errRes.error.code, "MODE_MISMATCH");

    const push = createPush("clients.list", { clients: [] });
    assert.equal(push.kind, "push");
    assert.equal(push.type, "clients.list");
  });
});