"use client";
/** "Cabe mais um corte?": simula na hora, no navegador, com a fila e o ritmo que vieram do servidor. */
import * as React from "react";
import { useTranslations } from "next-intl";
import { Gauge, Plus } from "@/components/icons";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { simulateNewBatch, type OpenBatch } from "@/lib/capacity";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function CapacitySimulator({ open, perDay, today, locale, canCreate }: { open: OpenBatch[]; perDay: number | null; today: string; locale: string; canCreate: boolean }) {
  const t = useTranslations("agenda");
  const tc = useTranslations("common");
  const [qty, setQty] = React.useState("");
  const [ops, setOps] = React.useState("2");
  const [due, setDue] = React.useState("");
  const quantity = Number(qty) || 0;
  const result = React.useMemo(
    () => (quantity > 0 && perDay ? simulateNewBatch(open, perDay, today, { quantity, ops: Math.max(1, Number(ops) || 1), dueDate: due || null }) : null),
    [open, perDay, today, quantity, ops, due],
  );
  const date = result?.finishOn ? formatDate(result.finishOn, locale, { weekday: "short" }) : "";
  const message = !perDay
    ? t("simNoRhythm")
    : !result
      ? t("simEmpty")
      : result.status === "late"
        ? t("simResultLate", { date })
        : result.status === "tight"
          ? t("simResultTight", { date })
          : result.status === "no_due"
            ? t("simResultNoDue", { date })
            : t("simResultOk", { date });
  const tone = result?.status === "late" ? "bg-overdue-calote-bg text-overdue-calote-fg" : result?.status === "tight" ? "bg-rework-bg text-rework-fg" : "bg-mint-soft";
  const num = (v: string) => v.replace(/\D/g, "").slice(0, 6);

  return (
    <section aria-labelledby="sim-title" data-tour="agenda-simulator" className="rounded-[2rem] border border-ink/[0.06] bg-card p-5 shadow-soft sm:p-6">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Gauge aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id="sim-title" className="text-lg font-medium">
            {t("simTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("simLead")}</p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Field id="sim-qty" label={t("simQty")}>
          {(a) => <Input {...a} inputMode="numeric" pattern="[0-9]*" value={qty} onChange={(e) => setQty(num(e.target.value))} className="tabular-money text-lg" placeholder="300" />}
        </Field>
        <Field id="sim-ops" label={t("simOps")}>
          {(a) => <Input {...a} inputMode="numeric" pattern="[0-9]*" value={ops} onChange={(e) => setOps(num(e.target.value).slice(0, 2))} className="tabular-money text-lg" />}
        </Field>
        <Field id="sim-due" label={t("simDue")} optional={tc("optional")} className="col-span-2">
          {(a) => <Input {...a} type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} />}
        </Field>
      </div>
      <div aria-live="polite" className={cn("mt-4 rounded-2xl px-4 py-3", tone)}>
        <p className="font-medium">{message}</p>
        {result && result.newlyLate.length > 0 ? <p className="mt-1 text-sm">{t("simPushes", { count: result.newlyLate.length })}</p> : null}
      </div>
      {canCreate ? (
        <Link href="/lotes/nuevo" className={cn(buttonVariants({ variant: "outline", block: true }), "mt-4")}>
          <Plus aria-hidden="true" />
          {t("simAccept")}
        </Link>
      ) : null}
    </section>
  );
}
