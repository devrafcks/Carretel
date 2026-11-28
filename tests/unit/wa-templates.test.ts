import { describe, expect, it } from "vitest";
import { chargeMessage, proofMessage, receiptMessage, reminderMessage } from "@/lib/wa-templates";
import { LOCALES } from "@/i18n/locales";

const item = { deliveredOn: "10/11", quantity: 300, reference: "B12", amountCents: 90000, url: "https://x.test/c/abc" };

describe("mensagens de WhatsApp nos 5 idiomas", () => {
  it.each(LOCALES)("%s: comprovante, cobrança, recibo e lembrete trazem os dados", (loc) => {
    const p = proofMessage(loc, { client: "Lua", workshop: "Taller Rosa", quantity: 300, reference: "B12", grid: { M: 100, P: 200 }, amountCents: 90000, url: "https://x.test/c/abc" });
    expect(p).toContain("Lua");
    expect(p).toContain("300");
    expect(p).toContain("https://x.test/c/abc");
    expect(chargeMessage(loc, { client: "Lua", amountCents: 90000, deliveredOn: "10/11", days: 3, pix: "PIXCODE", url: "u" })).toContain("PIXCODE");
    expect(receiptMessage(loc, { worker: "Rosa", grossCents: 1000, advancesCents: 200, netCents: 800, url: "r" })).toContain("Rosa");
    for (const tone of ["gentle", "firm"] as const) {
      const m = reminderMessage(loc, tone, { client: "Lua", workshop: "Taller Rosa", items: [item], totalCents: 90000, oldestDays: 5, pix: "PIXCODE" });
      expect(m).toContain("B12");
      expect(m).toContain("PIXCODE");
    }
  });

  it("textos diferentes por idioma (não cai tudo no português)", () => {
    const msgs = LOCALES.map((l) => receiptMessage(l, { worker: "Rosa", grossCents: 1000, advancesCents: 200, netCents: 800, url: "r" }));
    expect(new Set(msgs).size).toBe(LOCALES.length);
  });
});
