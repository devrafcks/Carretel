"use client";
/** Gastos do mês: anotar, editar, apagar e repetir os fixos do mês anterior. */
import * as React from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { errorToast, withRef } from "@/components/app/error-toast";
import { Pencil, Plus, RefreshCw, Trash2 } from "@/components/icons";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { copyRecurringExpensesAction, createExpenseAction, deleteExpenseAction, updateExpenseAction } from "@/app/pro-actions";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/expense-categories";
import { centsToInput, formatBRL, parseMoneyInput } from "@/lib/money";
import { formatDate, todayISO } from "@/lib/dates";
import { monthRange } from "@/lib/profit";
import { cn } from "@/lib/utils";

export type ExpenseView = { id: string; category: ExpenseCategory; description: string | null; amountCents: number; spentOn: string; recurring: boolean };

function useErr() {
  const t = useTranslations();
  return (code?: string) => (code && t.has(`errors.${code}`) ? t(`errors.${code}` as "errors.server_error") : t("common.errorGeneric"));
}

export function ExpensesBoard({ locale, month, canWrite, expenses, canCopyRecurring }: { locale: string; month: string; canWrite: boolean; expenses: ExpenseView[]; canCopyRecurring: boolean }) {
  const t = useTranslations("expenses");
  const router = useRouter();
  const errMsg = useErr();
  const [editing, setEditing] = React.useState<ExpenseView | "new" | null>(null);
  const [pending, start] = React.useTransition();
  const total = expenses.reduce((a, e) => a + e.amountCents, 0);

  const copy = () =>
    start(async () => {
      const r = await copyRecurringExpensesAction(month);
      if (!r.ok) return void errorToast(errMsg(r.error), r.ref);
      toast.success(t("copied", { count: r.data?.created ?? 0 }));
      router.refresh();
    });

  return (
    <section aria-labelledby="exp-list" className="rounded-[2rem] border border-ink/[0.06] bg-card p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="exp-list" className="text-lg font-medium">
            {t("listTitle")}
          </h2>
          <p className="text-sm text-muted-foreground tabular-money">{t("total", { amount: formatBRL(total, locale) })}</p>
        </div>
        {canWrite ? (
          <div className="flex flex-wrap gap-2">
            {canCopyRecurring ? (
              <Button variant="outline" disabled={pending} onClick={copy}>
                <RefreshCw aria-hidden="true" /> {t("copyRecurring")}
              </Button>
            ) : null}
            <Button onClick={() => setEditing("new")} data-tour="expenses-new">
              <Plus aria-hidden="true" /> {t("new")}
            </Button>
          </div>
        ) : null}
      </div>

      {expenses.length === 0 ? (
        <p className="mt-5 rounded-3xl border border-dashed border-ink/15 px-6 py-8 text-center text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="mt-4 divide-y divide-ink/[0.06]">
          {expenses.map((e) => (
            <ExpenseRow key={e.id} e={e} locale={locale} canWrite={canWrite} onEdit={() => setEditing(e)} />
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm text-muted-foreground">{t("tip")}</p>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing ? (
          <DialogContent title={editing === "new" ? t("new") : t("edit")} side="bottom" closeLabel={t("back")}>
            <ExpenseForm month={month} initial={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
          </DialogContent>
        ) : null}
      </Dialog>
    </section>
  );
}

function ExpenseRow({ e, locale, canWrite, onEdit }: { e: ExpenseView; locale: string; canWrite: boolean; onEdit: () => void }) {
  const t = useTranslations("expenses");
  const router = useRouter();
  const errMsg = useErr();
  const [pending, start] = React.useTransition();
  return (
    <li className="flex min-h-16 items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="truncate">{e.description || t(`categories.${e.category}`)}</span>
          {e.recurring ? <span className="rounded-full bg-mint-100 px-2 py-0.5 text-[0.6875rem] font-medium text-vivid-strong">{t("fixedBadge")}</span> : null}
        </p>
        <p className="text-sm text-muted-foreground">
          {e.description ? `${t(`categories.${e.category}`)} · ` : ""}
          {formatDate(e.spentOn, locale)}
        </p>
      </div>
      <p className="shrink-0 tabular-money">{formatBRL(e.amountCents, locale)}</p>
      {canWrite ? (
        <div className="flex shrink-0">
          <Button variant="ghost" size="icon" aria-label={t("edit")} onClick={onEdit}>
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("delete")}
            disabled={pending}
            onClick={() => {
              if (!window.confirm(t("deleteConfirm"))) return;
              start(async () => {
                const r = await deleteExpenseAction(e.id);
                if (!r.ok) return void errorToast(errMsg(r.error), r.ref);
                toast.success(t("deleted"));
                router.refresh();
              });
            }}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function ExpenseForm({ month, initial, onDone }: { month: string; initial: ExpenseView | null; onDone: () => void }) {
  const t = useTranslations("expenses");
  const tc = useTranslations("common");
  const router = useRouter();
  const errMsg = useErr();
  const { from, to } = monthRange(month);
  const today = todayISO();
  // data padrão: hoje se for o mês aberto; senão o último dia do mês escolhido
  const defaultDate = today >= from && today <= to ? today : to;
  const [category, setCategory] = React.useState<ExpenseCategory>(initial?.category ?? "rent");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [amount, setAmount] = React.useState(initial ? centsToInput(initial.amountCents) : "");
  const [spentOn, setSpentOn] = React.useState(initial?.spentOn ?? defaultDate);
  const [recurring, setRecurring] = React.useState(initial?.recurring ?? false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  // cmid fixo por formulário: tocar duas vezes em salvar não cria dois gastos
  const cmid = React.useMemo(() => crypto.randomUUID(), []);

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        const cents = parseMoneyInput(amount);
        if (!cents || cents <= 0) return setError(t("amountInvalid"));
        setError(null);
        const input = { category, description: description || null, amountCents: cents, spentOn, recurring };
        start(async () => {
          const r = initial ? await updateExpenseAction(initial.id, input) : await createExpenseAction(input, cmid);
          if (!r.ok) return setError(withRef(errMsg(r.error), r.ref));
          toast.success(initial ? t("updated") : t("saved"));
          onDone();
          router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="text-[0.9375rem] font-medium">{t("category")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn("min-h-11 rounded-full border px-4 text-sm transition-colors", category === c ? "border-primary bg-primary text-primary-foreground" : "border-ink/15 bg-card hover:border-ink/40")}
            >
              {t(`categories.${c}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ex-amount" label={t("amount")} error={error}>
          {(a) => <Input {...a} inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-money text-lg" autoComplete="off" />}
        </Field>
        <Field id="ex-date" label={t("date")}>
          {(a) => <Input {...a} type="date" value={spentOn} onChange={(e) => setSpentOn(e.target.value || defaultDate)} />}
        </Field>
      </div>
      <Field id="ex-desc" label={t("description")} optional={tc("optional")}>
        {(a) => <Input {...a} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} placeholder={t("descriptionPlaceholder")} autoComplete="off" />}
      </Field>
      <label htmlFor="ex-recurring" className="flex cursor-pointer gap-3 rounded-2xl border border-ink/10 p-4">
        <Checkbox id="ex-recurring" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} aria-describedby="ex-recurring-hint" />
        <span>
          <span className="block font-medium">{t("recurring")}</span>
          <span id="ex-recurring-hint" className="block text-sm text-muted-foreground">
            {t("recurringHint")}
          </span>
        </span>
      </label>
      <Button type="submit" size="lg" block disabled={pending}>
        {pending ? tc("saving") : t("save")}
      </Button>
    </form>
  );
}
