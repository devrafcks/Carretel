/** Consultas das telas (sempre via tenantDb). */
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, notInArray, sql } from "drizzle-orm";
import {
  advances,
  batchOperations,
  batches,
  clients,
  deliveryProofs,
  payments,
  productionLogs,
  receivables,
  settlements,
  workers,
} from "@/db/schema";
import type { TenantDb } from "@/db/tenant";
import { daysBetween, todayISO } from "@/lib/dates";
import { settlementPeriod } from "@/lib/settlement";

export async function dashboardSummary(tdb: TenantDb) {
  const today = todayISO();
  // Tudo em paralelo e só as colunas usadas (antes eram 7 idas ao banco em série, trazendo linhas inteiras).
  const [open, inProd, pendingLogs, pendingAdv, totals] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({ status: receivables.status, amountCents: receivables.amountCents, paidCents: receivables.paidCents, issuedOn: receivables.issuedOn })
        .from(receivables)
        .where(and(s(receivables), notInArray(receivables.status, ["paid", "written_off"]))),
    ),
    tdb.query((db, s) =>
      db
        .select({ id: batches.id, reference: batches.reference, quantity: batches.quantity, dueDate: batches.dueDate })
        .from(batches)
        .where(and(s(batches), inArray(batches.status, ["received", "in_production", "ready"]))),
    ),
    tdb.query((db, s) =>
      db
        .select({ amount: sql<number>`coalesce(sum(${productionLogs.amountCents}), 0)::int` })
        .from(productionLogs)
        .where(and(s(productionLogs), isNull(productionLogs.settlementId))),
    ),
    tdb.query((db, s) =>
      db
        .select({ amount: sql<number>`coalesce(sum(${advances.amountCents}), 0)::int` })
        .from(advances)
        .where(and(s(advances), isNull(advances.settlementId))),
    ),
    // as três contagens dos primeiros passos numa consulta só (agregado sempre devolve uma linha)
    tdb.query((db, s) =>
      db
        .select({
          batches: sql<number>`count(*)::int`,
          clients: sql<number>`(select count(*)::int from ${clients} where ${s(clients)})`,
          proofs: sql<number>`(select count(*)::int from ${deliveryProofs} where ${s(deliveryProofs)})`,
        })
        .from(batches)
        .where(s(batches)),
    ),
  ]);
  let owedCents = 0;
  let awaitingCents = 0;
  let awaiting = 0;
  let oldestOpen = 0;
  for (const r of open) {
    const left = r.amountCents - r.paidCents;
    if (r.status === "awaiting_confirmation") {
      awaitingCents += left;
      awaiting++;
    } else {
      owedCents += left;
      oldestOpen = Math.max(oldestOpen, daysBetween(r.issuedOn, today));
    }
  }
  const piecesInProduction = inProd.reduce((a, b) => a + b.quantity, 0);
  const period = settlementPeriod(new Date(today + "T00:00:00Z"));
  const dueSoon = inProd
    .filter((b) => b.dueDate && daysBetween(today, b.dueDate) <= 2)
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
    .slice(0, 3);
  const n = totals[0];
  return {
    owedCents,
    awaitingCents,
    openCount: open.length - awaiting,
    oldestOpenDays: oldestOpen,
    awaitingCount: awaiting,
    batchesInProduction: inProd.length,
    piecesInProduction,
    payrollPendingCents: (pendingLogs[0]?.amount ?? 0) - (pendingAdv[0]?.amount ?? 0),
    period,
    totalBatches: n?.batches ?? 0,
    totalClients: n?.clients ?? 0,
    totalProofs: n?.proofs ?? 0,
    dueSoon,
  };
}

export async function listBatches(tdb: TenantDb, opts: { status?: string[]; limit?: number } = {}) {
  return tdb.query((db, s) =>
    db
      .select({ batch: batches, clientName: clients.name })
      .from(batches)
      .leftJoin(clients, and(eq(clients.id, batches.clientId), s(clients)))
      .where(and(s(batches), opts.status ? inArray(batches.status, opts.status as (typeof batches.status.enumValues)[number][]) : undefined))
      .orderBy(desc(batches.createdAt))
      .limit(opts.limit ?? 50),
  );
}

export async function batchDetail(tdb: TenantDb, batchId: string) {
  const batch = await tdb.first(batches, eq(batches.id, batchId));
  if (!batch) return null;
  // depois do corte, o resto não depende um do outro: vai tudo junto
  const [client, ops, proofs, produced] = await Promise.all([
    batch.clientId ? tdb.first(clients, eq(clients.id, batch.clientId)) : Promise.resolve(undefined),
    tdb.select(batchOperations, eq(batchOperations.batchId, batchId), { orderBy: asc(batchOperations.createdAt) }),
    tdb.select(deliveryProofs, eq(deliveryProofs.batchId, batchId), { orderBy: desc(deliveryProofs.createdAt) }),
    tdb.query((db, s) =>
      db
        .select({ op: productionLogs.operationId, pieces: sql<number>`sum(${productionLogs.pieces})::int` })
        .from(productionLogs)
        .where(and(s(productionLogs), eq(productionLogs.batchId, batchId)))
        .groupBy(productionLogs.operationId),
    ),
  ]);
  const recs = proofs.length ? await tdb.select(receivables, inArray(receivables.deliveryProofId, proofs.map((p) => p.id))) : [];
  const delivered = proofs.filter((p) => !p.revokedAt).reduce((a, p) => a + p.quantity, 0);
  return { batch, client, ops, proofs, receivables: recs, produced, delivered };
}

export async function listClients(tdb: TenantDb) {
  return tdb.select(clients, isNull(clients.anonymizedAt), { orderBy: asc(clients.name) });
}

/** Por cliente: quanto deve hoje, cortes em aberto e total já trabalhado (para a lista de clientes). */
export async function clientStats(tdb: TenantDb) {
  const [owed, work] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({ clientId: receivables.clientId, owed: sql<number>`coalesce(sum(${receivables.amountCents} - ${receivables.paidCents}), 0)::int` })
        .from(receivables)
        .where(and(s(receivables), inArray(receivables.status, ["open", "partially_paid", "awaiting_confirmation", "disputed"])))
        .groupBy(receivables.clientId),
    ),
    tdb.query((db, s) =>
      db
        .select({
          clientId: batches.clientId,
          total: sql<number>`count(*)::int`,
          open: sql<number>`count(*) filter (where ${batches.status} in ('received', 'in_production', 'ready'))::int`,
          volume: sql<number>`coalesce(sum(${batches.totalCents}), 0)::bigint`,
        })
        .from(batches)
        .where(and(s(batches), ne(batches.status, "canceled")))
        .groupBy(batches.clientId),
    ),
  ]);
  const map = new Map<string, { owedCents: number; batches: number; openBatches: number; volumeCents: number }>();
  for (const w of work) if (w.clientId) map.set(w.clientId, { owedCents: 0, batches: w.total, openBatches: w.open, volumeCents: Number(w.volume) });
  for (const o of owed) if (o.clientId) map.set(o.clientId, { ...(map.get(o.clientId) ?? { batches: 0, openBatches: 0, volumeCents: 0 }), owedCents: o.owed });
  return map;
}

export async function listWorkers(tdb: TenantDb, includeInactive = false) {
  return tdb.select(workers, includeInactive ? undefined : eq(workers.active, true), { orderBy: asc(workers.name) });
}

export async function productionBoard(tdb: TenantDb) {
  const today = todayISO();
  // as consultas não dependem umas das outras (só as operações dependem dos cortes abertos)
  const [ws, todayLogs, pending, adv, openBatches, recentSettlements] = await Promise.all([
    listWorkers(tdb),
    tdb.query((db, s) =>
      db
        .select({ workerId: productionLogs.workerId, pieces: sql<number>`sum(${productionLogs.pieces})::int`, amount: sql<number>`sum(${productionLogs.amountCents})::int` })
        .from(productionLogs)
        .where(and(s(productionLogs), eq(productionLogs.workDate, today)))
        .groupBy(productionLogs.workerId),
    ),
    tdb.query((db, s) =>
      db
        .select({ workerId: productionLogs.workerId, amount: sql<number>`sum(${productionLogs.amountCents})::int`, pieces: sql<number>`sum(${productionLogs.pieces})::int` })
        .from(productionLogs)
        .where(and(s(productionLogs), isNull(productionLogs.settlementId)))
        .groupBy(productionLogs.workerId),
    ),
    tdb.query((db, s) =>
      db
        .select({ workerId: advances.workerId, amount: sql<number>`sum(${advances.amountCents})::int` })
        .from(advances)
        .where(and(s(advances), isNull(advances.settlementId)))
        .groupBy(advances.workerId),
    ),
    tdb.query((db, s) =>
      db
        .select({ batch: batches, clientName: clients.name })
        .from(batches)
        .leftJoin(clients, and(eq(clients.id, batches.clientId), s(clients)))
        .where(and(s(batches), inArray(batches.status, ["received", "in_production", "ready"])))
        .orderBy(asc(batches.dueDate)),
    ),
    tdb.query((db, s) =>
      db
        .select({ settlement: settlements, workerName: workers.name })
        .from(settlements)
        .innerJoin(workers, and(eq(workers.id, settlements.workerId), s(workers)))
        .where(s(settlements))
        .orderBy(desc(settlements.createdAt))
        .limit(20),
    ),
  ]);
  const ops = openBatches.length
    ? await tdb.select(batchOperations, inArray(batchOperations.batchId, openBatches.map((b) => b.batch.id)))
    : [];
  const by = <T extends { workerId: string }>(rows: T[]) => new Map(rows.map((r) => [r.workerId, r]));
  const t = by(todayLogs);
  const p = by(pending);
  const a = by(adv);
  return {
    workers: ws.map((w) => ({
      worker: w,
      todayPieces: t.get(w.id)?.pieces ?? 0,
      todayCents: t.get(w.id)?.amount ?? 0,
      pendingCents: p.get(w.id)?.amount ?? 0,
      pendingPieces: p.get(w.id)?.pieces ?? 0,
      advancesCents: a.get(w.id)?.amount ?? 0,
    })),
    openBatches,
    ops,
    recentSettlements,
  };
}

export async function receivablesBoard(tdb: TenantDb) {
  const today = todayISO();
  const rows = await tdb.query((db, s) =>
    db
      .select({ receivable: receivables, proof: deliveryProofs, client: clients, batch: { id: batches.id, reference: batches.reference } })
      .from(receivables)
      .innerJoin(deliveryProofs, and(eq(deliveryProofs.id, receivables.deliveryProofId), s(deliveryProofs)))
      .innerJoin(batches, and(eq(batches.id, deliveryProofs.batchId), s(batches)))
      .leftJoin(clients, and(eq(clients.id, receivables.clientId), s(clients)))
      .where(and(s(receivables), ne(receivables.status, "written_off")))
      .orderBy(asc(receivables.issuedOn)),
  );
  const items = rows.map((r) => ({
    ...r,
    openCents: r.receivable.amountCents - r.receivable.paidCents,
    days: daysBetween(r.receivable.issuedOn, today),
  }));
  const open = items.filter((i) => i.receivable.status !== "paid");
  const awaiting = open.filter((i) => i.receivable.status === "awaiting_confirmation");
  const confirmed = open.filter((i) => i.receivable.status !== "awaiting_confirmation");
  const buckets = { ok: 0, watch: 0, late: 0, critical: 0 };
  for (const i of confirmed) {
    const k = i.days <= 7 ? "ok" : i.days <= 15 ? "watch" : i.days <= 30 ? "late" : "critical";
    buckets[k] += i.openCents;
  }
  return {
    awaiting: awaiting.sort((a, b) => b.days - a.days),
    confirmed: confirmed.sort((a, b) => b.days - a.days),
    paid: items.filter((i) => i.receivable.status === "paid").slice(-10).reverse(),
    totalOpenCents: confirmed.reduce((a, i) => a + i.openCents, 0),
    totalAwaitingCents: awaiting.reduce((a, i) => a + i.openCents, 0),
    buckets,
  };
}

export async function paymentsFor(tdb: TenantDb, receivableId: string) {
  return tdb.select(payments, eq(payments.receivableId, receivableId), { orderBy: desc(payments.paidOn) });
}

export async function workerHistory(tdb: TenantDb, workerId: string, sinceISO: string) {
  const [logs, adv, sets] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({ log: productionLogs, op: batchOperations, batch: { reference: batches.reference } })
        .from(productionLogs)
        .innerJoin(batchOperations, and(eq(batchOperations.id, productionLogs.operationId), s(batchOperations)))
        .innerJoin(batches, and(eq(batches.id, productionLogs.batchId), s(batches)))
        .where(and(s(productionLogs), eq(productionLogs.workerId, workerId), gte(productionLogs.workDate, sinceISO)))
        .orderBy(desc(productionLogs.workDate))
        .limit(100),
    ),
    tdb.select(advances, and(eq(advances.workerId, workerId), gte(advances.givenOn, sinceISO)), { orderBy: desc(advances.givenOn) }),
    tdb.select(settlements, eq(settlements.workerId, workerId), { orderBy: desc(settlements.createdAt), limit: 10 }),
  ]);
  return { logs, advances: adv, settlements: sets };
}

export { lte };

/** Peças produzidas por dia (últimos `days` dias, inclusive hoje) — para o gráfico de barras finas. */
export async function productionSeries(tdb: TenantDb, days = 14) {
  const today = todayISO();
  const start = new Date(Date.parse(today + "T00:00:00Z") - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const rows = await tdb.query((db, s) =>
    db
      .select({ day: productionLogs.workDate, pieces: sql<number>`sum(${productionLogs.pieces})::int` })
      .from(productionLogs)
      .where(and(s(productionLogs), gte(productionLogs.workDate, start)))
      .groupBy(productionLogs.workDate),
  );
  const byDay = new Map(rows.map((r) => [r.day, r.pieces]));
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.parse(start + "T00:00:00Z") + i * 86_400_000).toISOString().slice(0, 10);
    return { day: d, pieces: byDay.get(d) ?? 0 };
  });
}

/** Recebido no mês (pagamentos) vs. emitido no mês (recebíveis) — para o "% recebido". */
export async function monthCollection(tdb: TenantDb) {
  const today = todayISO();
  const monthStart = today.slice(0, 8) + "01";
  const [paid, issued] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({ v: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
        .from(payments)
        .where(and(s(payments), gte(payments.paidOn, monthStart))),
    ),
    tdb.query((db, s) =>
      db
        .select({ v: sql<number>`coalesce(sum(${receivables.amountCents}), 0)::int` })
        .from(receivables)
        .where(and(s(receivables), gte(receivables.issuedOn, monthStart), ne(receivables.status, "written_off"))),
    ),
  ]);
  const paidCents = paid[0]?.v ?? 0;
  const issuedCents = issued[0]?.v ?? 0;
  return { paidCents, issuedCents, pct: issuedCents > 0 ? Math.min(100, (paidCents / issuedCents) * 100) : 0 };
}
