/** Gastos e lucro real do mês (plano completo). Sempre via tenantDb: só dados do próprio taller. */
import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { expenses, payments, productionLogs, type ExpenseCategory } from "@/db/schema";
import type { TenantDb } from "@/db/tenant";
import type { WorkshopContext } from "@/lib/session";
import { monthRange, recurringToCopy, shiftMonth, summarizeProfit } from "@/lib/profit";
import { DomainError, requirePremium, requireWrite } from "@/server/core";

type Ctx = Pick<WorkshopContext, "tdb" | "workshop" | "access" | "user">;

export interface ExpenseInput {
  category: ExpenseCategory;
  description: string | null;
  amountCents: number;
  spentOn: string;
  recurring: boolean;
}

export async function listExpenses(tdb: TenantDb, month: string) {
  const { from, to } = monthRange(month);
  return tdb.query((db, s) =>
    db
      .select({ id: expenses.id, category: expenses.category, description: expenses.description, amountCents: expenses.amountCents, spentOn: expenses.spentOn, recurring: expenses.recurring })
      .from(expenses)
      .where(and(s(expenses), gte(expenses.spentOn, from), lte(expenses.spentOn, to)))
      .orderBy(desc(expenses.spentOn), desc(expenses.createdAt)),
  );
}

/** Recebido (pagamentos) e mão de obra (produção lançada) de um intervalo. */
async function inflowAndLabor(tdb: TenantDb, from: string, to: string) {
  const [[rec], [lab]] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({ v: sql<number>`coalesce(sum(${payments.amountCents}), 0)::bigint` })
        .from(payments)
        .where(and(s(payments), gte(payments.paidOn, from), lte(payments.paidOn, to))),
    ),
    tdb.query((db, s) =>
      db
        .select({ v: sql<number>`coalesce(sum(${productionLogs.amountCents}), 0)::bigint` })
        .from(productionLogs)
        .where(and(s(productionLogs), gte(productionLogs.workDate, from), lte(productionLogs.workDate, to))),
    ),
  ]);
  return { receivedCents: Number(rec?.v ?? 0), laborCents: Number(lab?.v ?? 0) };
}

/** Lucro do mês com os gastos já listados (evita ler os gastos duas vezes na tela). */
export async function monthProfit(tdb: TenantDb, month: string, list?: Awaited<ReturnType<typeof listExpenses>>) {
  const { from, to } = monthRange(month);
  const [flows, rows] = await Promise.all([inflowAndLabor(tdb, from, to), list ? Promise.resolve(list) : listExpenses(tdb, month)]);
  return summarizeProfit({ ...flows, expenses: rows });
}

/** Últimos `months` meses terminando em `month`: entrou x saiu x lucro (para o gráfico). */
export async function profitTrend(tdb: TenantDb, month: string, months = 6) {
  const keys = Array.from({ length: months }, (_, i) => shiftMonth(month, i - (months - 1)));
  const from = monthRange(keys[0]!).from;
  const to = monthRange(month).to;
  const ym = (col: unknown) => sql<string>`to_char(${col}, 'YYYY-MM')`;
  const [rec, lab, exp] = await Promise.all([
    tdb.query((db, s) =>
      db
        .select({ m: ym(payments.paidOn), v: sql<number>`coalesce(sum(${payments.amountCents}), 0)::bigint` })
        .from(payments)
        .where(and(s(payments), gte(payments.paidOn, from), lte(payments.paidOn, to)))
        .groupBy(sql`1`),
    ),
    tdb.query((db, s) =>
      db
        .select({ m: ym(productionLogs.workDate), v: sql<number>`coalesce(sum(${productionLogs.amountCents}), 0)::bigint` })
        .from(productionLogs)
        .where(and(s(productionLogs), gte(productionLogs.workDate, from), lte(productionLogs.workDate, to)))
        .groupBy(sql`1`),
    ),
    tdb.query((db, s) =>
      db
        .select({ m: ym(expenses.spentOn), v: sql<number>`coalesce(sum(${expenses.amountCents}), 0)::bigint` })
        .from(expenses)
        .where(and(s(expenses), gte(expenses.spentOn, from), lte(expenses.spentOn, to)))
        .groupBy(sql`1`),
    ),
  ]);
  const map = (rows: { m: string; v: number }[]) => new Map(rows.map((r) => [r.m, Number(r.v)]));
  const r = map(rec);
  const l = map(lab);
  const e = map(exp);
  return keys.map((k) => {
    const inCents = r.get(k) ?? 0;
    const outCents = (l.get(k) ?? 0) + (e.get(k) ?? 0);
    return { month: k, inCents, outCents, profitCents: inCents - outCents };
  });
}

/** Quanto entrou no mês (para o convite do plano grátis: "entraram R$ X, quanto sobrou?"). */
export async function monthReceived(tdb: TenantDb, month: string) {
  const { from, to } = monthRange(month);
  return (await inflowAndLabor(tdb, from, to)).receivedCents;
}

/* ───── Escrita ───── */
export async function createExpenseCore(ctx: Ctx, v: ExpenseInput, cmid?: string) {
  requirePremium(ctx);
  requireWrite(ctx);
  const values = { category: v.category, description: v.description, amountCents: v.amountCents, spentOn: v.spentOn, recurring: v.recurring };
  if (cmid) return (await ctx.tdb.insertIdempotent(expenses, { ...values, clientMutationId: cmid })).row;
  return ctx.tdb.insert(expenses, values);
}

export async function updateExpenseCore(ctx: Ctx, id: string, v: ExpenseInput) {
  requirePremium(ctx);
  requireWrite(ctx);
  const rows = await ctx.tdb.update(expenses, { category: v.category, description: v.description, amountCents: v.amountCents, spentOn: v.spentOn, recurring: v.recurring }, eq(expenses.id, id));
  if (!rows.length) throw new DomainError("not_found");
  return rows[0]!;
}

export async function deleteExpenseCore(ctx: Ctx, id: string) {
  requirePremium(ctx);
  requireWrite(ctx);
  if (!(await ctx.tdb.delete(expenses, eq(expenses.id, id)))) throw new DomainError("not_found");
}

/** Copia para `month` os gastos fixos do mês anterior que ainda não estão lá. Devolve quantos criou. */
export async function copyRecurringExpensesCore(ctx: Ctx, month: string) {
  requirePremium(ctx);
  requireWrite(ctx);
  const prevMonth = shiftMonth(month, -1);
  return ctx.tdb.transaction(async (tx) => {
    const [prev, current] = await Promise.all([listExpenses(tx, prevMonth), listExpenses(tx, month)]);
    const toCreate = recurringToCopy(
      prev.filter((p) => p.recurring),
      current,
      month,
    );
    await tx.insertMany(
      expenses,
      toCreate.map((r) => ({ ...r, recurring: true })),
    );
    return toCreate.length;
  });
}
