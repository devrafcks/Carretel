import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CircleCheck, Clock, Link2Off, TriangleAlert } from "@/components/icons";
import { findQuoteByToken, hitRateLimit, markQuoteViewed, notifyWorkshop } from "@/db/public";
import { audit, requestMeta } from "@/lib/audit";
import { loadWorkshopContext } from "@/lib/session";
import { formatDate, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { quoteState } from "@/lib/quote";
import { BrandMark } from "@/components/brand/mark";
import { Card, Notice } from "@/components/ui/card";
import { brand } from "@/config/brand";
import { QuoteResponse } from "./quote-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Orçamento público: o cliente vê o preço e aceita ou recusa sem criar conta. */
export default async function QuotePublicPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("quotePublic");
  const meta = await requestMeta();
  const limited = await hitRateLimit(`quoteview:${meta.ip ?? "-"}`, 120, 600);
  const r = limited ? null : await findQuoteByToken(token);
  const other = locale === "es" ? "pt-BR" : "es";

  if (limited || !r) {
    return (
      <Shell other={other} token={token} title={t("title")}>
        <Card className="p-6 text-center">
          <Link2Off aria-hidden="true" className="mx-auto size-10 text-muted-foreground" />
          <p className="mt-3 text-lg font-semibold">{limited ? t("rateLimited") : t("invalid")}</p>
        </Card>
      </Shell>
    );
  }

  const { quote: q, workshop } = r;
  // o próprio taller conferindo o link não conta como "o cliente abriu"
  const isOwner = (await loadWorkshopContext())?.workshop.id === workshop.id;
  if (!q.viewedAt && !isOwner && (await markQuoteViewed(q.id))) {
    await notifyWorkshop(workshop.id, { kind: "quote_viewed", dedupeKey: `quoteview:${q.id}`, params: { client: q.clientName, ref: q.reference, amountCents: q.totalCents }, href: "/orcamentos" });
  }
  await audit("public_quote.view", { workshopId: workshop.id, actor: "public", resource: q.id });

  const state = quoteState(q, todayISO());
  const d = (v: string | Date) => formatDate(v, locale, { year: "numeric" });
  const rows: [string, string][] = [
    [t("to"), q.clientName],
    ...(q.reference ? [[t("reference"), q.reference] as [string, string]] : []),
    ...(q.description ? [[t("description"), q.description] as [string, string]] : []),
    [t("quantity"), String(q.quantity)],
    [t("unitPrice"), formatBRL(q.unitPriceCents, locale)],
    ...(q.dueDate ? [[t("due"), d(q.dueDate)] as [string, string]] : []),
    [t("validUntil"), d(q.validUntil)],
  ];

  return (
    <Shell other={other} token={token} title={t("title")}>
      <Card className="anim-rise ficha-corner rounded-3xl p-6">
        <p className="text-muted-foreground">{t("from")}</p>
        <h1 className="font-display text-2xl font-bold">{workshop.name}</h1>
        {workshop.city ? <p className="text-muted-foreground">{workshop.city}</p> : null}
        <hr className="stitch-rule my-4" />
        <dl className="space-y-2.5">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-semibold tabular-money">{v}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2.5">
            <dt className="font-semibold">{t("total")}</dt>
            <dd className="tabular-money text-2xl font-bold">{formatBRL(q.totalCents, locale)}</dd>
          </div>
        </dl>
      </Card>

      {state === "sent" ? (
        <QuoteResponse token={token} />
      ) : state === "expired" ? (
        <Notice tone="warning" icon={<Clock />} role="status">
          <p className="font-semibold">{t("expired", { date: d(q.validUntil) })}</p>
        </Notice>
      ) : state === "declined" ? (
        <Notice tone="warning" icon={<TriangleAlert />} role="status">
          <p className="font-semibold">{t("declined", { date: d(q.respondedAt ?? q.updatedAt) })}</p>
        </Notice>
      ) : (
        <Notice tone="success" icon={<CircleCheck />} role="status">
          <p className="font-semibold">{state === "converted" ? t("converted") : t("accepted", { name: q.responderName ?? "", date: d(q.respondedAt ?? q.updatedAt) })}</p>
        </Notice>
      )}
      {brand.showMadeWithFooter ? (
        <p className="pt-2 text-center text-muted-foreground">
          <a href={`/${locale}`} className="inline-flex min-h-12 items-center gap-2 underline-offset-4 hover:underline">
            <BrandMark className="size-5 text-primary" /> Carretel
          </a>
        </p>
      ) : null}
    </Shell>
  );
}

function Shell({ children, other, token, title }: { children: React.ReactNode; other: string; token: string; title: string }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <span className="inline-flex items-center gap-2 text-primary">
            <BrandMark />
            <span className="font-display text-lg font-extrabold text-foreground">Carretel</span>
            <span className="sr-only">{title}</span>
          </span>
          <a href={`/${other}/o/${token}`} lang={other} className="inline-flex min-h-12 items-center rounded-full border border-ink/15 bg-card px-4 font-bold shadow-soft">
            {other === "es" ? "Español" : "Português"}
          </a>
        </div>
      </header>
      <main id="conteudo" className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {children}
      </main>
    </div>
  );
}
