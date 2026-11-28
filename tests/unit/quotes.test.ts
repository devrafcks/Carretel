import { beforeAll, describe, expect, it } from "vitest";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { tenantDbFrom } from "@/db/tenant";
import type { DB } from "@/db/client";
import type { Access } from "@/lib/subscription";
import { addDaysISO, todayISO } from "@/lib/dates";
import { cancelQuoteCore, convertQuoteCore, createQuoteCore, listQuotes, quotesAcceptedThisMonth } from "@/server/quotes";

let db: DB;
let wsA: string;
let wsB: string;
let wsFree: string;

// as funções públicas usam getDb(): apontamos para o PGlite em memória do teste
const g = globalThis as typeof globalThis & { __carretelDb?: Promise<DB> };

const full: Access = { canWrite: true, canCreateBatch: true, canMarkPaid: true, reason: "ok", freeRemaining: 3 };
const ctxFor = (id: string, planStatus: "active" | "free" = "active") => ({ tdb: tenantDbFrom(db, id), workshop: { id, name: "T", city: null, planStatus } as never, access: full, user: { id: "u", email: "u@exemplo.test", name: "U" } });
const base = { clientId: null, clientName: "Lua", reference: "B12", description: "Fechamento", quantity: 200, unitPriceCents: 250, dueDate: null, validDays: 7 };

beforeAll(async () => {
  const client = new PGlite();
  const d = drizzle(client, { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  g.__carretelDb = Promise.resolve(db);
  const rows = await db.insert(schema.workshops).values([{ name: "A", planStatus: "active" }, { name: "B", planStatus: "active" }, { name: "F" }]).returning();
  [wsA, wsB, wsFree] = rows.map((r) => r.id) as [string, string, string];
});

describe("orçamentos", () => {
  it("grátis não cria (cadeado no servidor)", async () => {
    await expect(createQuoteCore(ctxFor(wsFree, "free"), base)).rejects.toThrow("premium_required");
  });

  it("aceite pelo link, conversão idempotente em corte e escopo por oficina", async () => {
    const { findQuoteByToken, respondQuote } = await import("@/db/public");
    const A = ctxFor(wsA);
    const q = await createQuoteCore(A, base);
    expect(q.totalCents).toBe(50_000);
    expect(q.validUntil).toBe(addDaysISO(todayISO(), 7));

    // não aceito ainda: não vira corte
    await expect(convertQuoteCore(A, q.id)).rejects.toThrow("quote_not_accepted");

    const found = await findQuoteByToken(q.publicToken);
    expect(found?.workshop.name).toBe("A");
    expect(await respondQuote(q.id, todayISO(), { accept: true, name: "Carlos", reason: null, ip: "127.0.0.1", ua: "teste" })).toBeTruthy();
    // segunda resposta não muda nada
    expect(await respondQuote(q.id, todayISO(), { accept: false, name: null, reason: "caro", ip: null, ua: null })).toBeNull();

    // outra oficina não converte
    await expect(convertQuoteCore(ctxFor(wsB), q.id)).rejects.toThrow();

    const r1 = await convertQuoteCore(A, q.id);
    const r2 = await convertQuoteCore(A, q.id);
    expect(r2.batchId).toBe(r1.batchId);
    const [batch] = await db.select().from(schema.batches).where(eq(schema.batches.id, r1.batchId));
    expect(batch).toMatchObject({ workshopId: wsA, quantity: 200, unitPriceCents: 250, totalCents: 50_000, reference: "B12" });

    expect((await listQuotes(A.tdb))[0]).toMatchObject({ status: "converted", batchId: r1.batchId });
    expect((await quotesAcceptedThisMonth(A.tdb)).count).toBe(1);
    expect(await listQuotes(ctxFor(wsB).tdb)).toHaveLength(0);
  });

  it("vencido não aceita resposta; cancelado some do link", async () => {
    const { findQuoteByToken, respondQuote } = await import("@/db/public");
    const A = ctxFor(wsA);
    const q = await createQuoteCore(A, { ...base, validDays: 1 });
    expect(await respondQuote(q.id, addDaysISO(todayISO(), 5), { accept: true, name: "X", reason: null, ip: null, ua: null })).toBeNull();
    await cancelQuoteCore(A, q.id);
    expect(await findQuoteByToken(q.publicToken)).toBeNull();
    await expect(cancelQuoteCore(A, q.id)).rejects.toThrow("quote_closed");
  });
});
