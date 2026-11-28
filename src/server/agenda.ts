/** Agenda de prazos e capacidade (plano completo). Sempre via tenantDb: só dados do próprio taller. */
import "server-only";
import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { batchOperations, batches, clients, deliveryProofs, outsourceShipments, productionLogs, workshopSettings } from "@/db/schema";
import type { TenantDb } from "@/db/tenant";
import { dailyThroughput, planSchedule, type OpenBatch, type Planned } from "@/lib/capacity";
import { productionSeries } from "@/server/queries";

const OPEN = ["received", "in_production", "ready"] as const;
/** Janela do ritmo: últimas 3 semanas (dias sem produção não contam). */
const RHYTHM_DAYS = 21;

export type AgendaBatch = OpenBatch & { reference: string | null; clientName: string | null; plan: Planned };

export async function agendaData(tdb: TenantDb, today: string) {
  const [open, series, shipments, settings] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({
          id: batches.id,
          reference: batches.reference,
          quantity: batches.quantity,
          dueDate: batches.dueDate,
          status: batches.status,
          createdAt: sql<string>`to_char(${batches.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS')`,
          clientName: clients.name,
        })
        .from(batches)
        .leftJoin(clients, and(eq(clients.id, batches.clientId), s(clients)))
        .where(and(s(batches), inArray(batches.status, [...OPEN])))
        .limit(300),
    ),
    productionSeries(tdb, RHYTHM_DAYS),
    tdb.query((db, s) =>
      db
        .select({ id: outsourceShipments.id, partnerName: outsourceShipments.partnerName, reference: outsourceShipments.reference, quantity: outsourceShipments.quantity, dueOn: outsourceShipments.dueOn })
        .from(outsourceShipments)
        .where(and(s(outsourceShipments), ne(outsourceShipments.status, "returned"), isNotNull(outsourceShipments.dueOn)))
        .limit(100),
    ),
    tdb.first(workshopSettings),
  ]);

  const ids = open.map((b) => b.id);
  // produção por operação e entregue por corte, só dos cortes abertos (duas consultas agregadas)
  const [ops, produced, delivered] = ids.length
    ? await Promise.all([
        tdb.query((db, s) => db.select({ id: batchOperations.id, batchId: batchOperations.batchId }).from(batchOperations).where(and(s(batchOperations), inArray(batchOperations.batchId, ids)))),
        tdb.query((db, s) =>
          db
            .select({ op: productionLogs.operationId, pieces: sql<number>`coalesce(sum(${productionLogs.pieces}), 0)::int` })
            .from(productionLogs)
            .where(and(s(productionLogs), inArray(productionLogs.batchId, ids)))
            .groupBy(productionLogs.operationId),
        ),
        tdb.query((db, s) =>
          db
            .select({ batchId: deliveryProofs.batchId, qty: sql<number>`coalesce(sum(${deliveryProofs.quantity}), 0)::int` })
            .from(deliveryProofs)
            .where(and(s(deliveryProofs), inArray(deliveryProofs.batchId, ids), isNull(deliveryProofs.revokedAt)))
            .groupBy(deliveryProofs.batchId),
        ),
      ])
    : [[], [], []];

  const producedByOp = new Map(produced.map((p) => [p.op, p.pieces]));
  const opsByBatch = new Map<string, number[]>();
  for (const o of ops) opsByBatch.set(o.batchId, [...(opsByBatch.get(o.batchId) ?? []), producedByOp.get(o.id) ?? 0]);
  const deliveredBy = new Map(delivered.map((d) => [d.batchId, d.qty]));

  const list: OpenBatch[] = open.map((b) => ({
    id: b.id,
    quantity: b.quantity,
    dueDate: b.dueDate,
    status: b.status,
    createdAt: b.createdAt,
    producedByOp: opsByBatch.get(b.id) ?? [],
    delivered: deliveredBy.get(b.id) ?? 0,
  }));
  const perDay = dailyThroughput(series);
  const plan = planSchedule(list, perDay, today);
  const listBy = new Map(list.map((b) => [b.id, b]));
  const meta = new Map(open.map((b) => [b.id, b]));

  // já na ordem da fila (prazo mais perto primeiro)
  const items: AgendaBatch[] = plan.map((p) => {
    const m = meta.get(p.id)!;
    return { ...listBy.get(p.id)!, reference: m.reference, clientName: m.clientName, plan: p };
  });

  return {
    perDay,
    workedDays: series.filter((d) => d.pieces > 0).length,
    items,
    /** para o simulador "cabe mais um corte?" (no navegador) */
    open: list,
    shipments,
    settlementDay: settings?.settlementDay ?? "saturday",
    settlementPeriod: settings?.settlementPeriod ?? "weekly",
  };
}

/** Convite do plano grátis: quantas peças abertas e quantos cortes com prazo (consulta leve). */
export async function agendaTeaser(tdb: TenantDb) {
  const [r] = await tdb.query((db, s) =>
    db
      .select({ pieces: sql<number>`coalesce(sum(${batches.quantity}), 0)::int`, withDue: sql<number>`count(${batches.dueDate})::int` })
      .from(batches)
      .where(and(s(batches), inArray(batches.status, ["received", "in_production"]))),
  );
  return { pieces: r?.pieces ?? 0, withDue: r?.withDue ?? 0 };
}
