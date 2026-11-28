/**
 * Lucro real do mês (puro, sem banco): o que entrou (pagamentos recebidos) menos o que saiu
 * (mão de obra produzida no mês + gastos do taller). Tudo em centavos inteiros.
 */
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/expense-categories";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonthKey(v: unknown): v is string {
  return typeof v === "string" && MONTH_RE.test(v);
}

/** "2026-11" → { from: "2026-11-01", to: "2026-11-30" } (último dia certo, inclusive fevereiro bissexto). */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** Soma `delta` meses a "AAAA-MM". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Mesmo dia em outro mês, sem passar do fim (31/jan → 28 ou 29/fev). */
export function sameDayIn(month: string, dayISO: string): string {
  const day = Number(dayISO.slice(8, 10)) || 1;
  const { to } = monthRange(month);
  const last = Number(to.slice(8, 10));
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export interface ProfitInput {
  receivedCents: number;
  laborCents: number;
  expenses: { category: ExpenseCategory; amountCents: number }[];
}

export interface ProfitSummary {
  receivedCents: number;
  laborCents: number;
  expensesCents: number;
  /** o que saiu: mão de obra + gastos */
  costCents: number;
  profitCents: number;
  /** lucro sobre o que entrou (null quando não entrou nada) */
  marginPct: number | null;
  byCategory: Record<ExpenseCategory, number>;
}

export function summarizeProfit(i: ProfitInput): ProfitSummary {
  const byCategory = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, 0])) as Record<ExpenseCategory, number>;
  let expensesCents = 0;
  for (const e of i.expenses) {
    byCategory[e.category] += e.amountCents;
    expensesCents += e.amountCents;
  }
  const costCents = i.laborCents + expensesCents;
  const profitCents = i.receivedCents - costCents;
  return {
    receivedCents: i.receivedCents,
    laborCents: i.laborCents,
    expensesCents,
    costCents,
    profitCents,
    marginPct: i.receivedCents > 0 ? Math.round((profitCents / i.receivedCents) * 1000) / 10 : null,
    byCategory,
  };
}

/** Variação em % entre dois valores (null sem base para comparar). */
export function changePct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

type RecurringRow = { category: ExpenseCategory; description: string | null; amountCents: number; spentOn: string };

const sig = (r: Pick<RecurringRow, "category" | "description" | "amountCents">) => `${r.category}|${(r.description ?? "").trim().toLowerCase()}|${r.amountCents}`;

/**
 * Gastos fixos do mês anterior que ainda não estão no mês alvo (mesma categoria, descrição e valor).
 * Devolve já com a data no mês alvo. Repetir duas vezes não duplica.
 */
export function recurringToCopy(previous: RecurringRow[], existing: Pick<RecurringRow, "category" | "description" | "amountCents">[], targetMonth: string): RecurringRow[] {
  const have = new Set(existing.map(sig));
  const out: RecurringRow[] = [];
  for (const r of previous) {
    const k = sig(r);
    if (have.has(k)) continue;
    have.add(k);
    out.push({ category: r.category, description: r.description, amountCents: r.amountCents, spentOn: sameDayIn(targetMonth, r.spentOn) });
  }
  return out;
}
