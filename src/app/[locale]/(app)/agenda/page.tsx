import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarEvent, Scissors, Truck, Wallet } from "@/components/icons";
import { requireWorkshop } from "@/lib/session";
import { isPremium } from "@/lib/subscription";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/app/page-header";
import { PremiumGate, ProBadge } from "@/components/app/premium";
import { StatusBadge, type DomainTone } from "@/components/ui/status-badge";
import { addDaysISO, formatDate, todayISO } from "@/lib/dates";
import { planSchedule, type OpenBatch, type ScheduleStatus } from "@/lib/capacity";
import { settlementPeriodFor } from "@/lib/settlement";
import { agendaData, agendaTeaser, type AgendaBatch } from "@/server/agenda";
import { cn } from "@/lib/utils";
import { CapacitySimulator } from "./simulator";

export const dynamic = "force-dynamic";

const TONE: Record<ScheduleStatus, DomainTone> = { on_track: "paid", tight: "rework", late: "overdue-calote", no_due: "neutral", unknown: "neutral" };
const WEEKDAY: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const DOT: Record<ScheduleStatus, string> = { on_track: "bg-vivid", tight: "bg-rework-fg", late: "bg-overdue-calote-fg", no_due: "bg-ink/40", unknown: "bg-ink/40" };

/** Exemplo (fictício) mostrado desfocado no plano grátis — nunca os dados reais. */
function sample(today: string) {
  const mk = (id: string, ref: string, client: string, quantity: number, dueIn: number, produced: number[], status = "in_production"): OpenBatch & { reference: string; clientName: string } => ({
    id,
    reference: ref,
    clientName: client,
    quantity,
    dueDate: addDaysISO(today, dueIn),
    status,
    createdAt: today,
    producedByOp: produced,
    delivered: 0,
  });
  const raw = [mk("s1", "B12", "Confecções Lua", 300, 2, [300, 180]), mk("s2", "V7", "Bruma Modas", 500, 4, [120, 0]), mk("s3", "J3", "Moda Centro", 200, 9, [0, 0]), mk("s4", "C9", "Ateliê Sol", 150, 1, [150], "ready")];
  const perDay = 380;
  const plan = new Map(planSchedule(raw, perDay, today).map((p) => [p.id, p]));
  const items: AgendaBatch[] = raw.map((b) => ({ ...b, plan: plan.get(b.id)! })).sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  return { perDay, workedDays: 14, items, open: raw, shipments: [{ id: "o1", partnerName: "Facção Exemplo", reference: "B12", quantity: 120, dueOn: addDaysISO(today, 3) }], settlementDay: "saturday", settlementPeriod: "weekly" as const };
}

export default async function AgendaPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireWorkshop();
  const t = await getTranslations("agenda");
  const tc = await getTranslations("common");
  const premium = isPremium(ctx.workshop.planStatus, ctx.access);
  const today = todayISO();
  const [d, teaserData] = await Promise.all([premium ? agendaData(ctx.tdb, today) : Promise.resolve(sample(today)), premium ? Promise.resolve(null) : agendaTeaser(ctx.tdb)]);
  const teaser = teaserData && teaserData.pieces > 0 ? t("lockedTeaser", { count: teaserData.pieces }) : null;

  const queue = d.items.reduce((a, i) => a + i.plan.remaining, 0);
  const queueDays = d.perDay ? Math.ceil(queue / d.perDay) : null;
  const atRisk = d.items.filter((i) => i.plan.status === "late" || i.plan.status === "tight").length;
  const day = (iso: string) => formatDate(iso, locale, { weekday: "short" });

  // calendário: 4 semanas a partir da segunda desta semana
  const dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
  const start = addDaysISO(today, -dow);
  const days = Array.from({ length: 28 }, (_, i) => addDaysISO(start, i));
  const end = days[days.length - 1]!;
  const paydays = new Set<string>();
  const step = d.settlementPeriod === "biweekly" ? 14 : 7;
  for (let p = settlementPeriodFor(new Date(today + "T00:00:00Z"), d.settlementPeriod === "biweekly" ? "biweekly" : "weekly", WEEKDAY[d.settlementDay] ?? 6).end; p <= end; p = addDaysISO(p, step)) paydays.add(p);
  const events = new Map<string, Ev[]>();
  const push = (iso: string | null, e: Ev) => {
    if (!iso || iso < start || iso > end) return;
    events.set(iso, [...(events.get(iso) ?? []), e]);
  };
  for (const i of d.items) push(i.dueDate, { key: i.id, kind: "batch", label: [i.clientName, i.reference].filter(Boolean).join(" · ") || t("noRef"), status: i.plan.status, href: premium ? `/lotes/${i.id}` : undefined });
  for (const s of d.shipments) push(s.dueOn, { key: s.id, kind: "outsource", label: t("outsourceBack", { name: s.partnerName }), href: premium ? "/faccao" : undefined });
  for (const p of paydays) push(p, { key: "pay" + p, kind: "payday", label: t("payday"), href: premium ? "/produccion?tab=acerto" : undefined });
  const weekdayNames = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 5 + i, 12))).replace(".", ""));
  const hasEvents = [...events.values()].some((l) => l.length);

  const stat = "rounded-[2rem] border border-ink/[0.06] bg-card p-5 shadow-soft sm:p-6";
  const content = (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div className={stat}>
          <p className="text-sm text-muted-foreground">{t("rhythmTitle")}</p>
          <p className="mt-2 text-2xl font-light tabular-money">{d.perDay ? t("rhythm", { count: d.perDay }) : "—"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{d.perDay ? t("rhythmLead", { count: d.workedDays }) : t("rhythmUnknown")}</p>
        </div>
        <div className={stat}>
          <p className="text-sm text-muted-foreground">{t("queueTitle")}</p>
          <p className="mt-2 text-2xl font-light tabular-money">{t("queue", { count: queue })}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {queueDays !== null ? `${t("queueDays", { count: queueDays })} · ` : ""}
            {t("queueHint")}
          </p>
        </div>
        <div className={cn(stat, atRisk > 0 && "border-overdue-calote-border")}>
          <p className="text-sm text-muted-foreground">{t("riskTitle")}</p>
          <p className={cn("mt-2 text-2xl font-light", atRisk > 0 && "text-overdue-calote-fg")}>{t("risk", { count: atRisk })}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("riskHint")}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby="queue-title" className="rounded-[2rem] border border-ink/[0.06] bg-card p-5 shadow-soft sm:p-6">
          <h2 id="queue-title" className="text-lg font-medium">
            {t("listTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("listLead")}</p>
          {d.items.length === 0 ? (
            <p className="mt-5 rounded-3xl border border-dashed border-ink/15 px-6 py-8 text-center text-muted-foreground">{t("empty")}</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {d.items.map((i) => {
                const body = (
                  <>
                    <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", DOT[i.plan.status])} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{[i.clientName, i.reference ? `${tc("reference")} ${i.reference}` : null].filter(Boolean).join(" · ") || t("noRef")}</span>
                      <span className="block text-sm text-muted-foreground">
                        {t("remaining", { count: i.plan.remaining })}
                        {i.dueDate ? ` · ${t("dueOn", { date: day(i.dueDate) })}` : ""}
                      </span>
                      {i.plan.finishOn ? (
                        <span className="mt-0.5 block text-sm">
                          {t("finishOn", { date: day(i.plan.finishOn) })}
                          {i.plan.slackDays !== null ? (
                            <span className="text-muted-foreground"> · {i.plan.slackDays < 0 ? t("slackLate", { count: -i.plan.slackDays }) : t("slackOk", { count: i.plan.slackDays })}</span>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                    <StatusBadge tone={TONE[i.plan.status]} label={t(`status.${i.plan.status}`)} className="shrink-0" />
                  </>
                );
                const cls = "flex items-start gap-3 rounded-3xl border border-ink/[0.06] px-4 py-3.5";
                return (
                  <li key={i.id}>
                    {premium ? (
                      <Link href={`/lotes/${i.id}`} className={cn(cls, "transition-colors hover:bg-mint-50")}>
                        {body}
                      </Link>
                    ) : (
                      <div className={cls}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <div className="lg:sticky lg:top-24">
          <CapacitySimulator open={d.open} perDay={d.perDay} today={today} locale={locale} canCreate={premium && ctx.access.canCreateBatch} />
        </div>
      </div>

      <section aria-labelledby="cal-title" className="rounded-[2rem] border border-ink/[0.06] bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="cal-title" className="text-lg font-medium">
              {t("calendarTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("calendarLead")}</p>
          </div>
          <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            <li className="inline-flex items-center gap-1.5">
              <Scissors aria-hidden="true" className="size-4" /> {t("legendBatch")}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Truck aria-hidden="true" className="size-4" /> {t("legendOutsource")}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Wallet aria-hidden="true" className="size-4" /> {t("legendPayday")}
            </li>
          </ul>
        </div>
        {/* computador: grade de 7 colunas; celular: só os dias com algo marcado */}
        <div className="mt-5 hidden grid-cols-7 gap-1.5 md:grid">
          {weekdayNames.map((w) => (
            <p key={w} className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {w}
            </p>
          ))}
          {days.map((iso) => (
            <CalendarDay key={iso} iso={iso} today={today} events={events.get(iso) ?? []} todayLabel={t("today")} />
          ))}
        </div>
        <ul className="mt-4 space-y-3 md:hidden">
          {days
            .filter((iso) => (events.get(iso) ?? []).length)
            .map((iso) => (
              <li key={iso} className="rounded-2xl border border-ink/[0.06] p-3">
                <p className={cn("text-sm font-medium", iso === today && "text-vivid-strong")}>
                  {iso === today ? `${t("today")} · ` : ""}
                  {formatDate(iso, locale, { weekday: "long" })}
                </p>
                <EventList events={events.get(iso)!} />
              </li>
            ))}
          {!hasEvents ? <li className="text-sm text-muted-foreground">{t("noEvents")}</li> : null}
        </ul>
      </section>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} subtitle={premium ? t("lead") : t("lockedLead")} backHref="/mas" backLabel={t("back")} />
      <div className="-mt-2 flex items-center gap-3">
        <ProBadge />
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarEvent aria-hidden="true" className="size-4" />
          {formatDate(today, locale, { weekday: "long", day: "numeric", month: "long" })}
        </span>
      </div>
      <PremiumGate unlocked={premium} title={t("lockedTitle")} teaser={teaser}>
        {content}
      </PremiumGate>
    </div>
  );
}

type Ev = { key: string; kind: "batch" | "outsource" | "payday"; label: string; status?: ScheduleStatus; href?: string };

function EventList({ events }: { events: Ev[] }) {
  return (
    <ul className="mt-1.5 space-y-1">
      {events.map((e) => {
        const Icon = e.kind === "batch" ? Scissors : e.kind === "outsource" ? Truck : Wallet;
        const inner = (
          <>
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{e.label}</span>
          </>
        );
        const cls = cn(
          "flex min-h-7 items-center gap-1.5 rounded-lg px-2 text-xs",
          e.kind === "payday" ? "bg-sun/40" : e.kind === "outsource" ? "bg-mint-100" : e.status === "late" ? "bg-overdue-calote-bg text-overdue-calote-fg" : e.status === "tight" ? "bg-rework-bg text-rework-fg" : "bg-mint-50",
        );
        return (
          <li key={e.key}>
            {e.href ? (
              <Link href={e.href} className={cn(cls, "hover:ring-1 hover:ring-ink/20")}>
                {inner}
              </Link>
            ) : (
              <span className={cls}>{inner}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CalendarDay({ iso, today, events, todayLabel }: { iso: string; today: string; events: Ev[]; todayLabel: string }) {
  const past = iso < today;
  return (
    <div className={cn("min-h-24 rounded-2xl border p-1.5", iso === today ? "border-primary" : "border-ink/[0.06]", past && "opacity-50")}>
      <p className={cn("px-1 text-sm tabular-money", iso === today ? "font-medium text-vivid-strong" : "text-muted-foreground")}>
        {Number(iso.slice(8, 10))}
        {iso === today ? <span className="sr-only"> {todayLabel}</span> : null}
      </p>
      {events.length ? <EventList events={events} /> : null}
    </div>
  );
}
