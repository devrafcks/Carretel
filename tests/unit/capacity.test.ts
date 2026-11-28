import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addWorkdays, dailyThroughput, planSchedule, queueOrder, remainingUnits, simulateNewBatch, type OpenBatch } from "@/lib/capacity";

const b = (o: Partial<OpenBatch> & { id: string }): OpenBatch => ({ quantity: 100, dueDate: null, status: "received", createdAt: "2026-11-01", producedByOp: [], delivered: 0, ...o });

describe("ritmo da equipe", () => {
  it("média só dos dias trabalhados", () => {
    expect(dailyThroughput([{ day: "a", pieces: 100 }, { day: "b", pieces: 0 }, { day: "c", pieces: 200 }, { day: "d", pieces: 300 }])).toBe(200);
  });
  it("poucos dias: não arrisca estimativa", () => {
    expect(dailyThroughput([{ day: "a", pieces: 500 }, { day: "b", pieces: 400 }])).toBeNull();
  });
});

describe("trabalho que falta", () => {
  it("soma o que falta em cada operação", () => {
    expect(remainingUnits({ quantity: 300, status: "in_production", producedByOp: [300, 120, 0], delivered: 0 })).toBe(480);
  });
  it("sem operação: quantidade menos entregue; pronto: nada", () => {
    expect(remainingUnits({ quantity: 300, status: "received", producedByOp: [], delivered: 100 })).toBe(200);
    expect(remainingUnits({ quantity: 300, status: "ready", producedByOp: [0], delivered: 0 })).toBe(0);
  });
  it("lançar a mais numa operação não vira trabalho negativo", () => {
    expect(remainingUnits({ quantity: 100, status: "in_production", producedByOp: [150, 50], delivered: 0 })).toBe(50);
  });
});

describe("dias úteis", () => {
  it("pula o domingo", () => {
    // 2026-11-28 é sábado
    expect(addWorkdays("2026-11-28", 1)).toBe("2026-11-30");
    expect(addWorkdays("2026-11-29", 0)).toBe("2026-11-30");
    expect(addWorkdays("2026-11-23", 6)).toBe("2026-11-30");
  });
  it("nunca cai num domingo (propriedade)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 60 }), (offset, n) => {
        const start = new Date(Date.UTC(2026, 0, 1) + offset * 86_400_000).toISOString().slice(0, 10);
        expect(new Date(addWorkdays(start, n) + "T12:00:00Z").getUTCDay()).not.toBe(0);
      }),
    );
  });
});

describe("fila e previsão", () => {
  const today = "2026-11-23"; // segunda

  it("prazo mais perto primeiro, sem prazo no fim", () => {
    const order = queueOrder([b({ id: "x" }), b({ id: "late", dueDate: "2026-12-10" }), b({ id: "soon", dueDate: "2026-11-25" })]).map((x) => x.id);
    expect(order).toEqual(["soon", "late", "x"]);
  });

  it("acumula a fila no ritmo e marca no prazo, apertado e atrasado", () => {
    const plan = planSchedule(
      [
        b({ id: "a", quantity: 200, dueDate: "2026-11-27" }), // 200 → 1º dia (seg)
        b({ id: "b", quantity: 400, dueDate: "2026-11-25" }), // vem antes: 400 → seg e ter
        b({ id: "c", quantity: 600, dueDate: "2026-11-26" }), // 1000 acumulado → sex
      ],
      200,
      today,
    );
    const by = Object.fromEntries(plan.map((p) => [p.id, p]));
    expect(by.b).toMatchObject({ finishOn: "2026-11-24", status: "tight", slackDays: 1 });
    expect(by.c).toMatchObject({ finishOn: "2026-11-27", status: "late", slackDays: -1 });
    expect(by.a).toMatchObject({ finishOn: "2026-11-28", status: "late" }); // sábado conta como dia útil
  });

  it("sem ritmo não inventa data", () => {
    const [p] = planSchedule([b({ id: "a", dueDate: "2026-11-30" })], null, today);
    expect(p).toMatchObject({ finishOn: null, status: "unknown" });
  });

  it("corte pronto fica para hoje mesmo com fila na frente", () => {
    const plan = planSchedule([b({ id: "a", quantity: 1000, dueDate: "2026-11-24" }), b({ id: "r", status: "ready", dueDate: "2026-11-30" })], 100, today);
    expect(plan.find((p) => p.id === "r")).toMatchObject({ finishOn: today, status: "on_track" });
  });
});

describe("cabe mais um corte?", () => {
  it("mostra quando fica pronto e quem passa a atrasar", () => {
    const open = [b({ id: "a", quantity: 300, dueDate: "2026-11-25" })];
    const ok = simulateNewBatch(open, 300, "2026-11-23", { quantity: 300, ops: 1, dueDate: "2026-11-30" });
    expect(ok).toMatchObject({ finishOn: "2026-11-24", status: "on_track", newlyLate: [] });
    // corte novo com prazo antes entra na frente e empurra o "a" para depois do prazo
    const push = simulateNewBatch(open, 300, "2026-11-23", { quantity: 900, ops: 1, dueDate: "2026-11-24" });
    expect(push.newlyLate).toEqual(["a"]);
  });
});
