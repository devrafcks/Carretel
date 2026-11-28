import { describe, expect, it } from "vitest";
import { acceptRate, canConvert, canRespond, quoteState } from "@/lib/quote";

describe("orçamento", () => {
  it("vence depois da validade só se ainda estava enviado", () => {
    expect(quoteState({ status: "sent", validUntil: "2026-11-27" }, "2026-11-28")).toBe("expired");
    expect(quoteState({ status: "sent", validUntil: "2026-11-28" }, "2026-11-28")).toBe("sent");
    expect(quoteState({ status: "accepted", validUntil: "2026-11-01" }, "2026-11-28")).toBe("accepted");
  });
  it("cliente responde só enviado e válido", () => {
    expect(canRespond({ status: "sent", validUntil: "2026-12-01" }, "2026-11-28")).toBe(true);
    expect(canRespond({ status: "declined", validUntil: "2026-12-01" }, "2026-11-28")).toBe(false);
    expect(canRespond({ status: "sent", validUntil: "2026-11-01" }, "2026-11-28")).toBe(false);
  });
  it("vira corte só aceito e uma vez", () => {
    expect(canConvert({ status: "accepted", batchId: null })).toBe(true);
    expect(canConvert({ status: "accepted", batchId: "x" })).toBe(false);
    expect(canConvert({ status: "sent", batchId: null })).toBe(false);
  });
  it("taxa de aceite conta convertidos como aceitos", () => {
    expect(acceptRate([{ status: "accepted" }, { status: "converted" }, { status: "declined" }, { status: "sent" }])).toBe(67);
    expect(acceptRate([{ status: "sent" }])).toBeNull();
  });
});
