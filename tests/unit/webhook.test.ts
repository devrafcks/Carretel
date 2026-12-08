import { describe, expect, it } from "vitest";
import { isForeignExternalId, signBody, verifyAbacateWebhook } from "@/lib/webhook";

const raw = JSON.stringify({ id: "log_fixture_123", event: "subscription.completed", data: { subscription: { id: "subs_x" } } });
const pk = "chave-publica-de-teste";
const secret = "segredo-de-teste-com-mais-de-32-caracteres!!";

describe("webhook AbacatePay", () => {
  it("assinatura válida", () => {
    expect(
      verifyAbacateWebhook({ raw, secretHeader: secret, signatureHeader: signBody(raw, pk), expectedSecret: secret, publicKey: pk }),
    ).toEqual({ ok: true });
  });
  it("secret errado", () => {
    expect(
      verifyAbacateWebhook({ raw, secretHeader: "x", signatureHeader: signBody(raw, pk), expectedSecret: secret, publicKey: pk }),
    ).toEqual({ ok: false, reason: "secret" });
  });
  it("corpo adulterado invalida a assinatura", () => {
    expect(
      verifyAbacateWebhook({
        raw: raw.replace("completed", "cancelled"),
        secretHeader: secret,
        signatureHeader: signBody(raw, pk),
        expectedSecret: secret,
        publicKey: pk,
      }),
    ).toEqual({ ok: false, reason: "signature" });
  });
  it("sem configuração recusa", () => {
    expect(
      verifyAbacateWebhook({ raw, secretHeader: secret, signatureHeader: "x", expectedSecret: undefined, publicKey: pk }),
    ).toEqual({ ok: false, reason: "config" });
  });
});

describe("loja compartilhada com outro app", () => {
  it("externalId só com UUID é de outro app", () => {
    expect(isForeignExternalId("0b6f3c1e-8a52-4d7e-9f41-2c3a5d6e7f80")).toBe(true);
  });
  it("externalId do Carretel e eventos sem externalId seguem normalmente", () => {
    expect(isForeignExternalId("ws_0b6f3c1e-8a52-4d7e-9f41-2c3a5d6e7f80_CARD_M_abc123")).toBe(false);
    expect(isForeignExternalId(null)).toBe(false);
    expect(isForeignExternalId("")).toBe(false);
  });
});
