import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { changePct, isMonthKey, monthRange, recurringToCopy, sameDayIn, shiftMonth, summarizeProfit } from "@/lib/profit";

describe("meses", () => {
  it("valida AAAA-MM", () => {
    expect(isMonthKey("2026-11")).toBe(true);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(isMonthKey("2026-1")).toBe(false);
    expect(isMonthKey(null)).toBe(false);
  });

  it("monta o intervalo do mês com o último dia certo", () => {
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2027-02").to).toBe("2027-02-28");
  });

  it("anda meses atravessando o ano", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-05", -5)).toBe("2025-12");
  });

  it("mesmo dia no outro mês sem passar do fim", () => {
    expect(sameDayIn("2027-02", "2027-01-31")).toBe("2027-02-28");
    expect(sameDayIn("2026-12", "2026-11-05")).toBe("2026-12-05");
  });
});

describe("lucro real", () => {
  it("entrou menos mão de obra e gastos", () => {
    const s = summarizeProfit({
      receivedCents: 1_000_000,
      laborCents: 450_000,
      expenses: [
        { category: "rent", amountCents: 150_000 },
        { category: "energy", amountCents: 40_000 },
        { category: "rent", amountCents: 10_000 },
      ],
    });
    expect(s.expensesCents).toBe(200_000);
    expect(s.costCents).toBe(650_000);
    expect(s.profitCents).toBe(350_000);
    expect(s.marginPct).toBe(35);
    expect(s.byCategory.rent).toBe(160_000);
    expect(s.byCategory.other).toBe(0);
  });

  it("sem entrada não inventa margem e mostra o prejuízo", () => {
    const s = summarizeProfit({ receivedCents: 0, laborCents: 10_000, expenses: [{ category: "other", amountCents: 5_000 }] });
    expect(s.profitCents).toBe(-15_000);
    expect(s.marginPct).toBeNull();
  });

  it("lucro sempre fecha a conta (propriedade)", () => {
    fc.assert(
      fc.property(fc.nat(10_000_000), fc.nat(5_000_000), fc.array(fc.nat(1_000_000), { maxLength: 20 }), (rec, labor, list) => {
        const s = summarizeProfit({ receivedCents: rec, laborCents: labor, expenses: list.map((a) => ({ category: "other" as const, amountCents: a })) });
        expect(s.profitCents + s.laborCents + s.expensesCents).toBe(rec);
        expect(Object.values(s.byCategory).reduce((a, b) => a + b, 0)).toBe(s.expensesCents);
      }),
    );
  });

  it("variação percentual", () => {
    expect(changePct(120, 100)).toBe(20);
    expect(changePct(-50, -100)).toBe(50);
    expect(changePct(10, 0)).toBeNull();
  });
});

describe("repetir gastos fixos", () => {
  const prev = [
    { category: "rent" as const, description: "Aluguel", amountCents: 150_000, spentOn: "2026-10-05" },
    { category: "energy" as const, description: "Luz", amountCents: 40_000, spentOn: "2026-10-31" },
  ];

  it("copia para o mês novo com a data ajustada", () => {
    const out = recurringToCopy(prev, [], "2026-11");
    expect(out).toEqual([
      { category: "rent", description: "Aluguel", amountCents: 150_000, spentOn: "2026-11-05" },
      { category: "energy", description: "Luz", amountCents: 40_000, spentOn: "2026-11-30" },
    ]);
  });

  it("não duplica o que já está lá (nem repetindo duas vezes)", () => {
    const out = recurringToCopy(prev, [{ category: "rent", description: " aluguel ", amountCents: 150_000 }], "2026-11");
    expect(out.map((o) => o.category)).toEqual(["energy"]);
    expect(recurringToCopy([...prev, prev[0]!], [], "2026-11")).toHaveLength(2);
  });
});
