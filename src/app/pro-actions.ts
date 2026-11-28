"use server";
/**
 * Server Actions dos recursos do plano completo: gastos e lucro real, orçamentos com aceite.
 * Mesmo padrão de src/app/module-actions.ts: sessão + oficina + zod; o cadeado é conferido no core.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWorkshop } from "@/lib/session";
import { TenantNotFoundError } from "@/db/tenant";
import { EXPENSE_CATEGORIES } from "@/db/schema";
import { DomainError } from "@/server/core";
import { copyRecurringExpensesCore, createExpenseCore, deleteExpenseCore, updateExpenseCore } from "@/server/expenses";
import { isMonthKey } from "@/lib/profit";
import { cancelQuoteCore, convertQuoteCore, createQuoteCore } from "@/server/quotes";
import type { ActionResult } from "./actions";
import { reportError } from "@/server/log";

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

function fail(err: unknown): { ok: false; error: string; field?: string; ref?: string } {
  if (err instanceof DomainError) return { ok: false, error: err.code };
  if (err instanceof TenantNotFoundError) return { ok: false, error: "not_found" };
  if (err instanceof z.ZodError) return { ok: false, error: "validation", field: err.issues[0]?.path.join(".") };
  const ref = reportError("pro_action_failed", err, { source: "action" });
  return { ok: false, error: "server_error", ref };
}

function done() {
  revalidatePath("/[locale]", "layout");
}

/* ───── Gastos ───── */
const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  description: optText(120),
  amountCents: z.number().int().min(1).max(100_000_000),
  spentOn: isoDate,
  recurring: z.boolean().default(false),
});

export async function createExpenseAction(input: z.input<typeof expenseSchema>, cmid?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireWorkshop();
    const row = await createExpenseCore(ctx, expenseSchema.parse(input), cmid ? uuid.parse(cmid) : undefined);
    done();
    return { ok: true, data: { id: row.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateExpenseAction(id: string, input: z.input<typeof expenseSchema>): Promise<ActionResult> {
  try {
    const ctx = await requireWorkshop();
    await updateExpenseCore(ctx, uuid.parse(id), expenseSchema.parse(input));
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteExpenseAction(id: string): Promise<ActionResult> {
  try {
    const ctx = await requireWorkshop();
    await deleteExpenseCore(ctx, uuid.parse(id));
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function copyRecurringExpensesAction(month: string): Promise<ActionResult<{ created: number }>> {
  try {
    if (!isMonthKey(month)) return { ok: false, error: "validation" };
    const ctx = await requireWorkshop();
    const created = await copyRecurringExpensesCore(ctx, month);
    done();
    return { ok: true, data: { created } };
  } catch (e) {
    return fail(e);
  }
}

/* ───── Orçamentos ───── */
const quoteSchema = z
  .object({
    clientId: uuid.nullable().optional().transform((v) => v ?? null),
    clientName: optText(120),
    reference: optText(80),
    description: optText(300),
    quantity: z.number().int().min(1).max(1_000_000),
    unitPriceCents: z.number().int().min(1).max(10_000_000),
    dueDate: isoDate.nullable().optional().transform((v) => v ?? null),
    validDays: z.number().int().min(1).max(60).default(7),
  })
  .refine((v) => v.clientId || v.clientName, { path: ["clientName"], message: "required" });

export async function createQuoteAction(input: z.input<typeof quoteSchema>): Promise<ActionResult<{ id: string; token: string }>> {
  try {
    const ctx = await requireWorkshop();
    const q = await createQuoteCore(ctx, quoteSchema.parse(input));
    done();
    return { ok: true, data: { id: q.id, token: q.publicToken } };
  } catch (e) {
    return fail(e);
  }
}

export async function cancelQuoteAction(id: string): Promise<ActionResult> {
  try {
    const ctx = await requireWorkshop();
    await cancelQuoteCore(ctx, uuid.parse(id));
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function convertQuoteAction(id: string): Promise<ActionResult<{ batchId: string }>> {
  try {
    const ctx = await requireWorkshop();
    const r = await convertQuoteCore(ctx, uuid.parse(id));
    done();
    return { ok: true, data: r };
  } catch (e) {
    return fail(e);
  }
}
