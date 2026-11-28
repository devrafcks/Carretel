import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireWorkshop } from "@/lib/session";
import { isPremium } from "@/lib/subscription";
import { appUrl } from "@/config/brand";
import { PageHeader } from "@/components/app/page-header";
import { PremiumGate, ProBadge } from "@/components/app/premium";
import { formatBRL } from "@/lib/money";
import { addDaysISO, todayISO } from "@/lib/dates";
import { acceptRate, quoteState } from "@/lib/quote";
import { listClients } from "@/server/queries";
import { listQuotes, quotesAcceptedThisMonth } from "@/server/quotes";
import { QuotesBoard, type QuoteItem } from "./quotes-client";

export const dynamic = "force-dynamic";

/** Exemplo (fictício) mostrado desfocado no plano grátis — nunca os dados reais. */
function sample(today: string): QuoteItem[] {
  const q = (id: string, clientName: string, reference: string, quantity: number, price: number, status: QuoteItem["status"], extra: Partial<QuoteItem> = {}): QuoteItem => ({
    id,
    clientName,
    clientPhone: null,
    link: "#",
    reference,
    description: null,
    quantity,
    unitPriceCents: price,
    totalCents: quantity * price,
    dueDate: addDaysISO(today, 10),
    validUntil: addDaysISO(today, 5),
    status,
    viewed: true,
    respondedAt: null,
    responderName: null,
    declineReason: null,
    batchId: null,
    ...extra,
  });
  return [
    q("s1", "Confecções Lua", "B12", 300, 320, "accepted", { respondedAt: today, responderName: "Carlos" }),
    q("s2", "Bruma Modas", "V7", 500, 280, "sent"),
    q("s3", "Moda Centro", "J3", 200, 450, "sent", { viewed: false }),
    q("s4", "Ateliê Sol", "C9", 150, 300, "declined", { respondedAt: today, responderName: "Ana", declineReason: "prazo curto" }),
  ];
}

export default async function OrcamentosPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireWorkshop();
  const t = await getTranslations("quotes");
  const premium = isPremium(ctx.workshop.planStatus, ctx.access);
  const today = todayISO();
  const base = appUrl();

  const [rows, clientRows, month] = await Promise.all([premium ? listQuotes(ctx.tdb) : Promise.resolve(null), listClients(ctx.tdb), premium ? quotesAcceptedThisMonth(ctx.tdb) : Promise.resolve({ count: 3, cents: 285000 })]);
  const items: QuoteItem[] = rows
    ? rows.map((r) => ({
        id: r.id,
        clientName: r.clientName,
        clientPhone: r.clientPhone,
        link: `${base}/${r.clientLocale ?? "pt-BR"}/o/${r.publicToken}`,
        reference: r.reference,
        description: r.description,
        quantity: r.quantity,
        unitPriceCents: r.unitPriceCents,
        totalCents: r.totalCents,
        dueDate: r.dueDate,
        validUntil: r.validUntil,
        status: r.status,
        viewed: Boolean(r.viewedAt),
        respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
        responderName: r.responderName,
        declineReason: r.declineReason,
        batchId: r.batchId,
      }))
    : sample(today);
  const waiting = items.filter((q) => quoteState(q, today) === "sent");
  const rate = acceptRate(items);
  const teaser = premium ? null : clientRows.length > 0 ? t("lockedTeaser", { count: clientRows.length }) : null;

  const stat = "rounded-[2rem] border border-ink/[0.06] bg-card p-5 shadow-soft sm:p-6";
  const content = (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div className={stat}>
          <p className="text-sm text-muted-foreground">{t("statsSent")}</p>
          <p className="mt-2 text-2xl font-light tabular-money">{waiting.length}</p>
          <p className="mt-1 text-sm text-muted-foreground tabular-money">{formatBRL(waiting.reduce((a, q) => a + q.totalCents, 0), locale)}</p>
        </div>
        <div className={stat}>
          <p className="text-sm text-muted-foreground">{t("statsAccepted")}</p>
          <p className="mt-2 text-2xl font-light tabular-money">{month.count}</p>
          <p className="mt-1 text-sm text-muted-foreground tabular-money">{formatBRL(month.cents, locale)}</p>
        </div>
        <div className={stat}>
          <p className="text-sm text-muted-foreground">{t("statsRate")}</p>
          <p className="mt-2 text-2xl font-light tabular-money">{rate === null ? "—" : `${rate}%`}</p>
          <p className="mt-1 text-sm text-muted-foreground">{rate === null ? t("statsRateEmpty") : " "}</p>
        </div>
      </div>
      <QuotesBoard
        locale={locale}
        canWrite={premium && ctx.access.canWrite}
        quotes={items}
        clients={clientRows.map((c) => ({ id: c.id, name: c.name, usualReference: c.usualReference, usualUnitPriceCents: c.usualUnitPriceCents }))}
        workshopName={ctx.workshop.name}
        baseUrl={base}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} subtitle={premium ? t("lead") : t("lockedLead")} backHref="/mas" backLabel={t("back")} />
      <div className="-mt-2">
        <ProBadge />
      </div>
      <PremiumGate unlocked={premium} title={t("lockedTitle")} teaser={teaser}>
        {content}
      </PremiumGate>
    </div>
  );
}
