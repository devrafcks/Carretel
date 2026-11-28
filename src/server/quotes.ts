/** Orçamentos com aceite (plano completo): lado do taller. O lado do cliente (link público) fica em src/db/public.ts. */
import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { clients, quotes } from "@/db/schema";
import type { TenantDb } from "@/db/tenant";
import type { WorkshopContext } from "@/lib/session";
import { publicToken } from "@/lib/crypto";
import { addDaysISO, todayISO } from "@/lib/dates";
import { canConvert } from "@/lib/quote";
import { DomainError, createBatchCore, requirePremium, requireWrite } from "@/server/core";

type Ctx = Pick<WorkshopContext, "tdb" | "workshop" | "access" | "user">;

export interface QuoteInput {
  clientId: string | null;
  clientName: string | null;
  reference: string | null;
  description: string | null;
  quantity: number;
  unitPriceCents: number;
  dueDate: string | null;
  validDays: number;
}

export async function listQuotes(tdb: TenantDb, limit = 100) {
  return tdb.query((db, s) =>
    db
      .select({
        id: quotes.id,
        clientId: quotes.clientId,
        clientName: quotes.clientName,
        clientPhone: clients.phoneE164,
        clientLocale: clients.preferredLocale,
        reference: quotes.reference,
        description: quotes.description,
        quantity: quotes.quantity,
        unitPriceCents: quotes.unitPriceCents,
        totalCents: quotes.totalCents,
        dueDate: quotes.dueDate,
        validUntil: quotes.validUntil,
        status: quotes.status,
        publicToken: quotes.publicToken,
        viewedAt: quotes.viewedAt,
        respondedAt: quotes.respondedAt,
        responderName: quotes.responderName,
        declineReason: quotes.declineReason,
        batchId: quotes.batchId,
        createdAt: quotes.createdAt,
      })
      .from(quotes)
      .leftJoin(clients, and(eq(clients.id, quotes.clientId), s(clients)))
      .where(s(quotes))
      .orderBy(desc(quotes.createdAt))
      .limit(limit),
  );
}

/** Aceitos no mês corrente (inclui os que já viraram corte). */
export async function quotesAcceptedThisMonth(tdb: TenantDb) {
  const since = new Date(todayISO().slice(0, 8) + "01T00:00:00-03:00");
  const [r] = await tdb.query((db, s) =>
    db
      .select({ n: sql<number>`count(*)::int`, cents: sql<number>`coalesce(sum(${quotes.totalCents}), 0)::bigint` })
      .from(quotes)
      .where(and(s(quotes), sql`${quotes.status} in ('accepted', 'converted')`, gte(quotes.respondedAt, since))),
  );
  return { count: r?.n ?? 0, cents: Number(r?.cents ?? 0) };
}

export async function createQuoteCore(ctx: Ctx, v: QuoteInput) {
  requirePremium(ctx);
  requireWrite(ctx);
  let clientName = v.clientName?.trim() || null;
  if (v.clientId) {
    const c = await ctx.tdb.get(clients, eq(clients.id, v.clientId), "client");
    clientName = c.name;
  }
  if (!clientName) throw new DomainError("validation");
  return ctx.tdb.insert(quotes, {
    clientId: v.clientId,
    clientName,
    reference: v.reference,
    description: v.description,
    quantity: v.quantity,
    unitPriceCents: v.unitPriceCents,
    totalCents: v.quantity * v.unitPriceCents,
    dueDate: v.dueDate,
    validUntil: addDaysISO(todayISO(), v.validDays),
    publicToken: publicToken(),
  });
}

export async function cancelQuoteCore(ctx: Ctx, id: string) {
  requirePremium(ctx);
  requireWrite(ctx);
  const rows = await ctx.tdb.update(quotes, { status: "canceled", updatedAt: new Date() }, and(eq(quotes.id, id), eq(quotes.status, "sent"))!);
  if (!rows.length) throw new DomainError("quote_closed");
}

/**
 * Orçamento aceito → corte. Idempotente: o id do orçamento é o client_mutation_id do corte,
 * então tocar duas vezes (ou reenviar da fila) devolve o mesmo corte.
 */
export async function convertQuoteCore(ctx: Ctx, id: string) {
  requirePremium(ctx);
  const q = await ctx.tdb.get(quotes, eq(quotes.id, id), "quote");
  if (q.batchId) return { batchId: q.batchId };
  if (!canConvert(q)) throw new DomainError("quote_not_accepted");
  const clientStillThere = q.clientId ? await ctx.tdb.first(clients, eq(clients.id, q.clientId)) : undefined;
  const { batch } = await createBatchCore(
    ctx,
    {
      clientId: clientStillThere?.id,
      newClientName: clientStillThere ? undefined : q.clientName,
      reference: q.reference ?? undefined,
      quantity: q.quantity,
      unitPriceCents: q.unitPriceCents,
      dueDate: q.dueDate ?? undefined,
      suppliesBy: "client",
      suppliesNote: q.description ?? undefined,
      photoIds: [],
      operations: [],
    },
    q.id,
  );
  await ctx.tdb.update(quotes, { status: "converted", batchId: batch.id, updatedAt: new Date() }, eq(quotes.id, q.id));
  return { batchId: batch.id };
}
