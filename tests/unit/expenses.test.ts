import { beforeAll, describe, expect, it } from "vitest";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { tenantDbFrom } from "@/db/tenant";
import type { DB } from "@/db/client";
import type { Access } from "@/lib/subscription";
import { copyRecurringExpensesCore, createExpenseCore, deleteExpenseCore, listExpenses, monthProfit, profitTrend } from "@/server/expenses";
import { createWorkerCore } from "@/server/core";

let db: DB;
let wsA: string;
let wsB: string;
let wsFree: string;

const full: Access = { canWrite: true, canCreateBatch: true, canMarkPaid: true, reason: "ok", freeRemaining: 3 };

function ctxFor(id: string, planStatus: "active" | "free" = "active") {
  return { tdb: tenantDbFrom(db, id), workshop: { id, name: "T", city: null, planStatus } as never, access: full, user: { id: "u", email: "u@exemplo.test", name: "U" } };
}

beforeAll(async () => {
  const client = new PGlite();
  const d = drizzle(client, { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  const rows = await db.insert(schema.workshops).values([{ name: "A", planStatus: "active" }, { name: "B", planStatus: "active" }, { name: "F", planStatus: "free" }]).returning();
  [wsA, wsB, wsFree] = rows.map((r) => r.id) as [string, string, string];
});

describe("gastos e lucro real", () => {
  it("plano grátis não grava gasto (cadeado também no servidor)", async () => {
    await expect(createExpenseCore(ctxFor(wsFree, "free"), { category: "rent", description: null, amountCents: 100, spentOn: "2026-11-02", recurring: false })).rejects.toThrow("premium_required");
  });

  it("lucro do mês = recebido - mão de obra - gastos, só do próprio taller", async () => {
    const A = ctxFor(wsA);
    const B = ctxFor(wsB);
    await createExpenseCore(A, { category: "rent", description: "Aluguel", amountCents: 150_000, spentOn: "2026-10-05", recurring: true });
    await createExpenseCore(A, { category: "energy", description: "Luz", amountCents: 40_000, spentOn: "2026-10-28", recurring: true });
    await createExpenseCore(A, { category: "supplies", description: "Linha", amountCents: 12_000, spentOn: "2026-10-10", recurring: false });
    await createExpenseCore(B, { category: "rent", description: "Aluguel B", amountCents: 999_999, spentOn: "2026-10-05", recurring: true });

    // mão de obra: produção lançada no mês (cria corte, operação e pessoa direto no banco)
    const w = await createWorkerCore(A, { name: "Rosa", isEmployee: false });
    const [batch] = await db.insert(schema.batches).values({ workshopId: wsA, quantity: 100, unitPriceCents: 300, totalCents: 30000 }).returning();
    const [op] = await db.insert(schema.batchOperations).values({ workshopId: wsA, batchId: batch!.id, machine: "recta", pieceRateCents: 50 }).returning();
    await db.insert(schema.productionLogs).values({ workshopId: wsA, batchId: batch!.id, workerId: w.id, operationId: op!.id, workDate: "2026-10-12", pieces: 100, amountCents: 5_000 });

    const p = await monthProfit(A.tdb, "2026-10");
    expect(p.expensesCents).toBe(202_000);
    expect(p.laborCents).toBe(5_000);
    expect(p.receivedCents).toBe(0);
    expect(p.profitCents).toBe(-207_000);
    expect(p.byCategory.rent).toBe(150_000);

    const trend = await profitTrend(A.tdb, "2026-11", 3);
    expect(trend.map((t) => t.month)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(trend[1]).toMatchObject({ inCents: 0, outCents: 207_000, profitCents: -207_000 });
  });

  it("repete os gastos fixos do mês anterior uma vez só", async () => {
    const A = ctxFor(wsA);
    expect(await copyRecurringExpensesCore(A, "2026-11")).toBe(2);
    expect(await copyRecurringExpensesCore(A, "2026-11")).toBe(0);
    const nov = await listExpenses(A.tdb, "2026-11");
    expect(nov.map((e) => [e.category, e.spentOn]).sort()).toEqual([
      ["energy", "2026-11-28"],
      ["rent", "2026-11-05"],
    ]);
  });

  it("outra oficina não apaga gasto alheio", async () => {
    const [e] = await listExpenses(ctxFor(wsA).tdb, "2026-11");
    await expect(deleteExpenseCore(ctxFor(wsB), e!.id)).rejects.toThrow("not_found");
    await deleteExpenseCore(ctxFor(wsA), e!.id);
    expect(await listExpenses(ctxFor(wsA).tdb, "2026-11")).toHaveLength(1);
  });
});
