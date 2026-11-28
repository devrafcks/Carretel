import { beforeAll, describe, expect, it } from "vitest";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { tenantDbFrom } from "@/db/tenant";
import type { DB } from "@/db/client";
import { createBatchCore, createClientCore } from "@/server/core";
import { dashboardSummary } from "@/server/queries";
import type { Access } from "@/lib/subscription";

let db: DB;
let wsA: string;
let wsB: string;

const fullAccess: Access = { canWrite: true, canCreateBatch: true, canMarkPaid: true, reason: "ok", freeRemaining: 3 };

function ctxFor(id: string, name: string) {
  return {
    tdb: tenantDbFrom(db, id),
    workshop: { id, name, city: "São Paulo", planStatus: "active" } as never,
    access: fullAccess,
    user: { id: "u_" + name, email: name + "@exemplo.test", name },
  };
}

beforeAll(async () => {
  const client = new PGlite();
  const d = drizzle(client, { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  const [a] = await db.insert(schema.workshops).values({ name: "Taller Rosa", planStatus: "active" }).returning();
  const [b] = await db.insert(schema.workshops).values({ name: "Taller Sol", planStatus: "active" }).returning();
  wsA = a!.id;
  wsB = b!.id;
});

describe("resumo do Hoje", () => {
  it("conta só o que é da oficina (as contagens agrupadas respeitam o escopo)", async () => {
    const A = ctxFor(wsA, "rosa");
    const B = ctxFor(wsB, "sol");
    await createClientCore(A, { name: "Carlos", preferredLocale: "pt-BR" });
    await createBatchCore(A, { quantity: 120, unitPriceCents: 300, photoIds: [], operations: [], suppliesBy: "client", newClientName: "Lua" });
    await createBatchCore(B, { quantity: 50, unitPriceCents: 200, photoIds: [], operations: [], suppliesBy: "client", newClientName: "Bruma" });
    await createBatchCore(B, { quantity: 70, unitPriceCents: 200, photoIds: [], operations: [], suppliesBy: "client" });

    const a = await dashboardSummary(A.tdb);
    expect(a.totalBatches).toBe(1);
    expect(a.totalClients).toBe(2);
    expect(a.totalProofs).toBe(0);
    expect(a.piecesInProduction).toBe(120);
    expect(a.batchesInProduction).toBe(1);

    const b = await dashboardSummary(B.tdb);
    expect(b.totalBatches).toBe(2);
    expect(b.totalClients).toBe(1);
    expect(b.piecesInProduction).toBe(120);
  });

  it("oficina sem nada devolve zeros", async () => {
    const [c] = await db.insert(schema.workshops).values({ name: "Taller Vazio", planStatus: "free" }).returning();
    const s = await dashboardSummary(tenantDbFrom(db, c!.id));
    expect(s).toMatchObject({ totalBatches: 0, totalClients: 0, totalProofs: 0, owedCents: 0, awaitingCents: 0, oldestOpenDays: 0, dueSoon: [] });
  });
});
