import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from "@/components/icons";
import { requireWorkshop } from "@/lib/session";
import { isPremium } from "@/lib/subscription";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/app/page-header";
import { PremiumGate, ProBadge } from "@/components/app/premium";
import { ChartCard } from "@/components/app/viz";
import { HBars, PairBars } from "@/components/app/report-charts";
import { formatBRL } from "@/lib/money";
import { todayISO } from "@/lib/dates";
import { changePct, isMonthKey, shiftMonth, summarizeProfit, type ProfitSummary } from "@/lib/profit";
import { EXPENSE_CATEGORIES } from "@/lib/expense-categories";
import { listExpenses, monthProfit, monthReceived, profitTrend } from "@/server/expenses";
import { cn } from "@/lib/utils";
import { ExpensesBoard, type ExpenseView } from "./expenses-client";

export const dynamic = "force-dynamic";

/* Exemplo (fictício) mostrado desfocado para quem ainda não assina — nunca os dados reais. */
function sample(month: string) {
  const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
  const list: ExpenseView[] = [
    { id: "s1", category: "rent", description: "Aluguel do galpão", amountCents: 180000, spentOn: day(5), recurring: true },
    { id: "s2", category: "energy", description: "Luz", amountCents: 42000, spentOn: day(10), recurring: true },
    { id: "s3", category: "supplies", description: "Linha e elástico", amountCents: 31500, spentOn: day(12), recurring: false },
    { id: "s4", category: "maintenance", description: "Conserto da overloque", amountCents: 15000, spentOn: day(18), recurring: false },
  ];
  const profit = summarizeProfit({ receivedCents: 1240000, laborCents: 520000, expenses: list });
  const trend = [-5, -4, -3, -2, -1, 0].map((d, i) => {
    const inCents = 980000 + i * 52000 + (i % 2) * 40000;
    const outCents = 690000 + i * 21000;
    return { month: shiftMonth(month, d), inCents, outCents, profitCents: inCents - outCents };
  });
  return { list, profit, prev: { ...profit, profitCents: Math.round(profit.profitCents * 0.86) }, trend };
}

export default async function GastosPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ m?: string }> }) {
  const { locale } = await params;
  const { m } = await searchParams;
  setRequestLocale(locale);
  const ctx = await requireWorkshop();
  const t = await getTranslations("expenses");
  const premium = isPremium(ctx.workshop.planStatus, ctx.access);
  const current = todayISO().slice(0, 7);
  // nunca abre mês futuro: o que não aconteceu ainda não tem lucro
  const month = isMonthKey(m) && m <= current ? m : current;
  const prevMonth = shiftMonth(month, -1);

  const d = premium
    ? await (async () => {
        const [list, prevList, trend] = await Promise.all([listExpenses(ctx.tdb, month), listExpenses(ctx.tdb, prevMonth), profitTrend(ctx.tdb, month, 6)]);
        const [profit, prev] = await Promise.all([monthProfit(ctx.tdb, month, list), monthProfit(ctx.tdb, prevMonth, prevList)]);
        return { list, profit, prev, trend, canCopy: prevList.some((e) => e.recurring) };
      })()
    : { ...sample(month), canCopy: false };

  const f = (c: number) => formatBRL(c, locale);
  const monthName = (k: string, style: "long" | "short" = "long") => {
    const s = new Intl.DateTimeFormat(locale, { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(`${k}-15T12:00:00Z`)).replace(".", "");
    // só a primeira letra (o capitalize do CSS deixava "Novembro De 2026")
    return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
  };
  const teaser = premium ? null : await monthReceived(ctx.tdb, month).then((c) => (c > 0 ? t("lockedTeaser", { amount: f(c) }) : null));

  const content = (
    <div className="space-y-4">
      <ProfitCard p={d.profit} prev={d.prev} format={f} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title={t("trendTitle")} lead={t("trendLead")}>
          <PairBars label={t("trendTitle")} labels={{ a: t("in"), b: t("out") }} format={f} data={d.trend.map((r) => ({ key: r.month, label: monthName(r.month, "short"), a: r.inCents, b: r.outCents }))} />
        </ChartCard>
        <ChartCard title={t("categoriesTitle")} lead={t("categoriesLead")}>
          <HBars
            items={[
              { key: "labor", label: t("labor"), value: d.profit.laborCents, display: f(d.profit.laborCents), tone: "ink" as const },
              ...EXPENSE_CATEGORIES.filter((c) => d.profit.byCategory[c] > 0)
                .sort((a, b) => d.profit.byCategory[b] - d.profit.byCategory[a])
                .map((c) => ({ key: c, label: t(`categories.${c}`), value: d.profit.byCategory[c], display: f(d.profit.byCategory[c]), tone: "vivid" as const })),
            ]}
          />
        </ChartCard>
      </div>
      <ExpensesBoard locale={locale} month={month} canWrite={premium && ctx.access.canWrite} expenses={d.list} canCopyRecurring={d.canCopy} />
    </div>
  );

  const nav = "inline-flex size-11 items-center justify-center rounded-full border border-ink/10 bg-card transition-colors hover:border-ink/30";
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} subtitle={premium ? t("lead") : t("lockedLead")} backHref="/mas" backLabel={t("back")} />
      <div className="-mt-2 flex flex-wrap items-center gap-3">
        <ProBadge />
        <nav aria-label={t("title")} className="ml-auto flex items-center gap-2">
          <Link href={`/gastos?m=${prevMonth}`} aria-label={t("prevMonth")} className={nav}>
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Link>
          <p className="min-w-36 text-center font-medium" aria-live="polite">
            {monthName(month)}
          </p>
          {month < current ? (
            <Link href={`/gastos?m=${shiftMonth(month, 1)}`} aria-label={t("nextMonth")} className={nav}>
              <ChevronRight aria-hidden="true" className="size-5" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cn(nav, "opacity-40")}>
              <ChevronRight className="size-5" />
            </span>
          )}
        </nav>
      </div>
      <PremiumGate unlocked={premium} title={t("lockedTitle")} teaser={teaser}>
        {content}
      </PremiumGate>
    </div>
  );
}

async function ProfitCard({ p, prev, format }: { p: ProfitSummary; prev: ProfitSummary; format: (c: number) => string }) {
  const t = await getTranslations("expenses");
  const delta = changePct(p.profitCents, prev.profitCents);
  const positive = p.profitCents >= 0;
  const rows: [string, string, number, string][] = [
    ["in", t("received"), p.receivedCents, t("receivedHint")],
    ["labor", t("labor"), -p.laborCents, t("laborHint")],
    ["spent", t("spent"), -p.expensesCents, t("spentHint")],
  ];
  return (
    <section aria-labelledby="profit-title" className="overflow-hidden rounded-[2rem] border border-ink/[0.06] bg-card shadow-soft">
      <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
        <div>
          <h2 id="profit-title" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <span className="size-2 rounded-full bg-vivid" aria-hidden="true" />
            {t("profitTitle")}
          </h2>
          <p className="mt-3 text-sm font-medium">{positive ? t("profit") : t("loss")}</p>
          <p className={cn("whitespace-nowrap text-4xl font-light tabular-money sm:text-5xl xl:text-6xl", !positive && "text-overdue-calote-fg")}>{format(Math.abs(p.profitCents))}</p>
          <p className="mt-2 text-muted-foreground">{p.marginPct === null ? t("noIncome") : t("margin", { pct: p.marginPct })}</p>
          {delta !== null && delta !== 0 ? (
            <p className={cn("mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm", delta > 0 ? "bg-paid-bg text-paid-fg" : "bg-rework-bg text-rework-fg")}>
              {delta > 0 ? <TrendingUp aria-hidden="true" className="size-4" /> : <TrendingDown aria-hidden="true" className="size-4" />}
              {delta > 0 ? t("vsPrevUp", { pct: Math.abs(delta) }) : t("vsPrevDown", { pct: Math.abs(delta) })}
            </p>
          ) : null}
        </div>
        <dl className="divide-y divide-ink/[0.06] rounded-3xl bg-mint-soft px-5">
          {rows.map(([k, label, v, hint]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-4">
              <dt>
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-muted-foreground">{hint}</span>
              </dt>
              <dd className="shrink-0 text-xl font-light tabular-money">
                {v < 0 ? "− " : ""}
                {format(Math.abs(v))}
              </dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 py-4">
            <dt className="font-medium">{positive ? t("profit") : t("loss")}</dt>
            <dd className={cn("shrink-0 text-2xl font-medium tabular-money", !positive && "text-overdue-calote-fg")}>{format(Math.abs(p.profitCents))}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
