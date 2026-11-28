import { beforeAll, describe, expect, it } from "vitest";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { tenantDbFrom } from "@/db/tenant";
import type { DB } from "@/db/client";
import { agendaData, agendaTeaser } from "@/server/agenda";
import { addDaysISO, todayISO } from "@/lib/dates";

let db: DB;
let wsA: string;
let wsB: string;

beforeAll(async () => {
  const client = new PGlite();
  const d = drizzle(client, { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  const rows = await db.insert(schema.workshops).values([{ name: "A", planStatus: "active" }, { name: "B", planStatus: "active" }]).returning();
  [wsA, wsB] = rows.map((r) => r.id) as [string, string];
});

describe("agenda", () => {
  it("monta a fila só com cortes do taller, com o que falta por operação e o ritmo", async () => {
    const today = todayISO();
    const [w] = await db.insert(schema.workers).values({ workshopId: wsA, name: "Rosa" }).returning();
    const [c] = await db.insert(schema.clients).values({ workshopId: wsA, name: "Lua" }).returning();
    const [b1] = await db.insert(schema.batches).values({ workshopId: wsA, clientId: c!.id, quantity: 100, unitPriceCents: 300, totalCents: 30000, dueDate: addDaysISO(today, 10), status: "in_production" }).returning();
    await db.insert(schema.batches).values({ workshopId: wsA, quantity: 50, unitPriceCents: 300, totalCents: 15000, status: "ready" });
    await db.insert(schema.batches).values({ workshopId: wsB, quantity: 999, unitPriceCents: 300, totalCents: 299700 });
    const ops = await db
      .insert(schema.batchOperations)
      .values([
        { workshopId: wsA, batchId: b1!.id, machine: "recta", pieceRateCents: 50 },
        { workshopId: wsA, batchId: b1!.id, machine: "overlock", pieceRateCents: 40 },
      ])
      .returning();
    // 3 dias de produção de 60 peças → ritmo 60/dia; operação 1 já com 100, operação 2 com 80
    for (const [i, op, pieces] of [
      [1, ops[0]!, 60],
      [2, ops[0]!, 40],
      [2, ops[1]!, 20],
      [3, ops[1]!, 60],
    ] as const) {
      await db.insert(schema.productionLogs).values({ workshopId: wsA, batchId: b1!.id, workerId: w!.id, operationId: op.id, workDate: addDaysISO(today, -i), pieces, amountCents: pieces * 10 });
    }

    const a = await agendaData(tenantDbFrom(db, wsA), today);
    expect(a.perDay).toBe(60);
    expect(a.workedDays).toBe(3);
    expect(a.items).toHaveLength(2);
    const first = a.items[0]!;
    expect(first.id).toBe(b1!.id);
    expect(first.clientName).toBe("Lua");
    expect(first.plan.remaining).toBe(20); // 100-100 + 100-80
    expect(first.plan.status).toBe("on_track");
    expect(a.items[1]!.plan.remaining).toBe(0);

    const t = await agendaTeaser(tenantDbFrom(db, wsA));
    expect(t).toEqual({ pieces: 100, withDue: 1 });
  });

  it("taller sem nada: fila vazia e sem ritmo", async () => {
    const [e] = await db.insert(schema.workshops).values({ name: "Vazio" }).returning();
    const a = await agendaData(tenantDbFrom(db, e!.id), todayISO());
    expect(a).toMatchObject({ perDay: null, items: [], shipments: [], settlementDay: "saturday" });
  });
});
