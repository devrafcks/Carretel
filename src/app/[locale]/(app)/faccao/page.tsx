import { getTranslations, setRequestLocale } from "next-intl/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { requireWorkshop } from "@/lib/session";
import { batches, clients, outsourceReturns, outsourceShipments } from "@/db/schema";
import { PageHeader } from "@/components/app/page-header";
import { summarizeShipment, isOverdue } from "@/lib/outsource";
import { todayISO } from "@/lib/dates";
import { OutsourceBoard, type ShipmentView } from "./outsource-client";
import { isPremium } from "@/lib/subscription";
import { PremiumGate } from "@/components/app/premium";

/** Exemplo (fictício) mostrado desfocado atrás do cadeado no plano grátis. */
const SAMPLE: ShipmentView[] = [
  {
    id: "sample-1",
    partnerName: "Facção Exemplo",
    partnerPhone: null,
    reference: "B12",
    quantity: 200,
    sentOn: "2026-11-03",
    dueOn: "2026-11-10",
    status: "partial",
    note: null,
    overdue: true,
    summary: { sent: 200, good: 150, defect: 6, missing: 0, pending: 44, difference: 50 },
    returns: [{ id: "r1", returnedOn: "2026-11-09", good: 150, defect: 6, missing: 0, note: null }],
  },
  {
    id: "sample-2",
    partnerName: "Costureira Exemplo",
    partnerPhone: null,
    reference: "V7",
    quantity: 80,
    sentOn: "2026-11-11",
    dueOn: "2026-11-18",
    status: "in_production",
    note: null,
    overdue: false,
    summary: { sent: 80, good: 0, defect: 0, missing: 0, pending: 80, difference: 80 },
    returns: [],
  },
];

/** Facção: peças enviadas para facção/costureira externa e o que voltou (bom, com defeito, faltante). */
export default async function FaccaoPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const ctx = await requireWorkshop();
  const t = await getTranslations("outsource");
  const premium = isPremium(ctx.workshop.planStatus, ctx.access);
  if (!premium) {
    return (
      <div>
        <PageHeader tone="indigo" illustration="/illustrations/acerto.svg" title={t("title")} subtitle={t("lockedLead")} backHref="/mas" backLabel={t("back")} />
        <PremiumGate unlocked={false} title={t("lockedTitle")} teaser={t("lockedTeaser")}>
          <OutsourceBoard locale={locale} canWrite={false} shipments={SAMPLE} batches={[]} />
        </PremiumGate>
      </div>
    );
  }
  const [shipments, openBatches] = await Promise.all([
    ctx.tdb.select(outsourceShipments, undefined, { orderBy: [desc(outsourceShipments.sentOn), desc(outsourceShipments.createdAt)], limit: 200 }),
    // só o que o seletor de corte mostra, já com o nome do cliente (antes vinham todos os clientes inteiros)
    ctx.tdb.query((db, sc) =>
      db
        .select({ id: batches.id, reference: batches.reference, quantity: batches.quantity, clientName: clients.name })
        .from(batches)
        .leftJoin(clients, and(eq(clients.id, batches.clientId), sc(clients)))
        .where(and(sc(batches), inArray(batches.status, ["received", "in_production", "ready"])))
        .orderBy(desc(batches.createdAt))
        .limit(100),
    ),
  ]);
  // devoluções só das remessas mostradas (antes vinham todas as do taller), agrupadas uma vez
  const returns = shipments.length
    ? await ctx.tdb.select(outsourceReturns, inArray(outsourceReturns.shipmentId, shipments.map((s) => s.id)), { orderBy: outsourceReturns.returnedOn })
    : [];
  const byShipment = new Map<string, typeof returns>();
  for (const r of returns) byShipment.set(r.shipmentId, [...(byShipment.get(r.shipmentId) ?? []), r]);
  const today = todayISO();

  const views: ShipmentView[] = shipments.map((s) => {
    const rets = byShipment.get(s.id) ?? [];
    const sum = summarizeShipment(s.quantity, rets);
    return {
      id: s.id,
      partnerName: s.partnerName,
      partnerPhone: s.partnerPhoneE164,
      reference: s.reference,
      quantity: s.quantity,
      sentOn: s.sentOn,
      dueOn: s.dueOn,
      status: s.status,
      note: s.note,
      overdue: isOverdue(s.dueOn, sum.pending, today),
      summary: sum,
      returns: rets.map((r) => ({ id: r.id, returnedOn: r.returnedOn, good: r.goodQty, defect: r.defectQty, missing: r.missingQty, note: r.note })),
    };
  });

  const active = views.filter((v) => v.status !== "returned");
  const piecesOut = active.reduce((a, v) => a + v.summary.pending, 0);

  return (
    <div>
      <PageHeader tone="indigo" illustration="/illustrations/acerto.svg" title={t("title")} subtitle={t("subtitle", { count: active.length, pieces: piecesOut })} backHref="/mas" backLabel={t("back")} />
      <OutsourceBoard
        locale={locale}
        canWrite={ctx.access.canWrite}
        shipments={views}
        batches={openBatches.map((b) => ({
          id: b.id,
          label: `${b.clientName ?? ""}${b.reference ? ` · ${b.reference}` : ""} · ${b.quantity}`.replace(/^ · /, ""),
          reference: b.reference,
          quantity: b.quantity,
        }))}
      />
    </div>
  );
}
