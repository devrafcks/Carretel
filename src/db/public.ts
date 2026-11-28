/**
 * Operações que, por natureza, NÃO são de uma oficina só (auditáveis, explícitas):
 * resolver membership do usuário, criar oficina, link público por token,
 * webhooks de billing, logs do Marco Civil, rate limit, parâmetros legais e crons.
 * Cada função devolve só o necessário e nunca aceita filtros arbitrários.
 */
import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { getDb } from "./client";
import { deleteBlobs } from "@/server/media-store";
import { slidingWindowDecision, windowStartFor, type RateDecision } from "@/lib/rate-limit";
import {
  accessAuditLogs,
  errorLogs,
  billingWebhookEvents,
  deliveryProofs,
  devAuthCodes,
  legalAcceptances,
  legalParams,
  mediaAssets,
  rateLimits,
  settlements,
  subscriptions,
  workshopMembers,
  workshops,
  workshopSettings,
  workers,
  receivables,
  clients,
  batches,
  notifications,
  quotes,
  type NotificationKind,
  type NotificationParams,
  type PlanStatus,
} from "./schema";

/* ───── Notificações vindas do link público (o cliente não tem conta; a oficina vem da prova) ───── */
export async function notifyWorkshop(
  workshopId: string,
  n: { kind: NotificationKind; dedupeKey: string; params: NotificationParams; href: string | null },
) {
  const db = await getDb();
  await db
    .insert(notifications)
    .values({ workshopId, kind: n.kind, dedupeKey: n.dedupeKey, params: n.params, href: n.href })
    .onConflictDoNothing({ target: [notifications.workshopId, notifications.dedupeKey] });
}

/** Dados que os avisos do link público precisam, a partir do resultado de findProofByToken. */
export function proofNotice(r: NonNullable<Awaited<ReturnType<typeof findProofByToken>>>): { params: NotificationParams; href: string } {
  return {
    params: { client: r.client?.name ?? r.proof.snapshot.client.name, ref: r.batch.reference, amountCents: r.proof.amountCents },
    href: `/lotes/${r.batch.id}`,
  };
}

/* ───── Link público de orçamento /o/[token] ───── */
export async function findQuoteByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const db = await getDb();
  const rows = await db
    .select({ quote: quotes, workshop: { id: workshops.id, name: workshops.name, city: workshops.city, deletedAt: workshops.deletedAt } })
    .from(quotes)
    .innerJoin(workshops, eq(workshops.id, quotes.workshopId))
    .where(eq(quotes.publicToken, token))
    .limit(1);
  const r = rows[0];
  if (!r || r.workshop.deletedAt || r.quote.status === "canceled") return null;
  return r;
}

export async function markQuoteViewed(quoteId: string) {
  const db = await getDb();
  const rows = await db.update(quotes).set({ viewedAt: new Date() }).where(and(eq(quotes.id, quoteId), isNull(quotes.viewedAt))).returning({ id: quotes.id });
  return rows.length > 0;
}

/** Resposta do cliente: só vale para orçamento enviado e dentro da validade (conferido no próprio UPDATE). */
export async function respondQuote(quoteId: string, today: string, data: { accept: boolean; name: string | null; reason: string | null; ip: string | null; ua: string | null }) {
  const db = await getDb();
  const [q] = await db
    .update(quotes)
    .set({
      status: data.accept ? "accepted" : "declined",
      respondedAt: new Date(),
      responderName: data.name,
      responderIp: data.ip,
      responderUserAgent: data.ua,
      declineReason: data.accept ? null : data.reason,
      updatedAt: new Date(),
    })
    .where(and(eq(quotes.id, quoteId), eq(quotes.status, "sent"), gte(quotes.validUntil, today)))
    .returning();
  return q ?? null;
}

/* ───── Membership / oficina ───── */
/** Oficina do usuário, o papel dele e a assinatura (uma ida ao banco por página em vez de duas). */
export async function findWorkshopForUser(userId: string) {
  const db = await getDb();
  const rows = await db
    .select({ workshop: workshops, role: workshopMembers.role, subscription: subscriptions })
    .from(workshopMembers)
    .innerJoin(workshops, eq(workshops.id, workshopMembers.workshopId))
    .leftJoin(subscriptions, eq(subscriptions.workshopId, workshops.id))
    .where(and(eq(workshopMembers.userId, userId), isNull(workshops.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createWorkshopForUser(input: {
  userId: string;
  email: string | null;
  workshop: typeof workshops.$inferInsert;
  acceptances: Array<{ document: "terms" | "privacy" | "no_forced_labor"; version: string; locale: string }>;
  ip: string | null;
  userAgent: string | null;
}) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: workshopMembers.workshopId })
      .from(workshopMembers)
      .where(eq(workshopMembers.userId, input.userId))
      .limit(1);
    if (existing[0]) return existing[0].id;
    const [ws] = await tx.insert(workshops).values(input.workshop).returning({ id: workshops.id });
    if (!ws) throw new Error("workshop_insert_failed");
    await tx.insert(workshopMembers).values({ workshopId: ws.id, userId: input.userId, email: input.email, role: "owner" });
    await tx.insert(workshopSettings).values({ workshopId: ws.id });
    if (input.acceptances.length) {
      await tx.insert(legalAcceptances).values(
        input.acceptances.map((a) => ({
          userId: input.userId,
          workshopId: ws.id,
          document: a.document,
          version: a.version,
          locale: a.locale,
          ip: input.ip,
          userAgent: input.userAgent,
        })),
      );
    }
    return ws.id;
  });
}

export async function setPlanStatus(workshopId: string, planStatus: PlanStatus) {
  const db = await getDb();
  await db.update(workshops).set({ planStatus, updatedAt: new Date() }).where(eq(workshops.id, workshopId));
}

/* ───── Link público de prova /c/[token] ───── */
export async function findProofByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const db = await getDb();
  const rows = await db
    .select({
      proof: deliveryProofs,
      workshop: {
        id: workshops.id,
        name: workshops.name,
        city: workshops.city,
        pixKey: workshops.pixKey,
        pixKeyType: workshops.pixKeyType,
        pixMerchantName: workshops.pixMerchantName,
        pixCity: workshops.pixCity,
        deletedAt: workshops.deletedAt,
      },
      receivable: receivables,
      client: { name: clients.name, preferredLocale: clients.preferredLocale },
      batch: { id: batches.id, reference: batches.reference },
    })
    .from(deliveryProofs)
    .innerJoin(workshops, eq(workshops.id, deliveryProofs.workshopId))
    .leftJoin(receivables, eq(receivables.deliveryProofId, deliveryProofs.id))
    .leftJoin(clients, eq(clients.id, receivables.clientId))
    .innerJoin(batches, eq(batches.id, deliveryProofs.batchId))
    .where(eq(deliveryProofs.publicToken, token))
    .limit(1);
  const r = rows[0];
  if (!r || r.workshop.deletedAt) return null;
  return r;
}

export async function markProofViewed(proofId: string, ip: string | null) {
  const db = await getDb();
  await db
    .update(deliveryProofs)
    .set({ viewedAt: new Date(), viewedIp: ip })
    .where(and(eq(deliveryProofs.id, proofId), isNull(deliveryProofs.viewedAt)));
}

export async function confirmProof(proofId: string, data: { name: string; ip: string | null; ua: string | null }) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [p] = await tx
      .update(deliveryProofs)
      .set({ confirmedAt: new Date(), confirmedName: data.name, confirmedIp: data.ip, confirmedUserAgent: data.ua })
      .where(and(eq(deliveryProofs.id, proofId), isNull(deliveryProofs.confirmedAt), isNull(deliveryProofs.revokedAt)))
      .returning();
    if (!p) return null;
    await tx
      .update(receivables)
      .set({ status: "open", updatedAt: new Date() })
      .where(and(eq(receivables.deliveryProofId, proofId), inArray(receivables.status, ["awaiting_confirmation", "disputed"])));
    return p;
  });
}

export async function disputeProof(proofId: string, data: { quantity: number; comment: string }) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [p] = await tx
      .update(deliveryProofs)
      .set({ disputedAt: new Date(), disputedQuantity: data.quantity, disputedComment: data.comment })
      .where(and(eq(deliveryProofs.id, proofId), isNull(deliveryProofs.confirmedAt), isNull(deliveryProofs.revokedAt)))
      .returning();
    if (!p) return null;
    await tx
      .update(receivables)
      .set({ status: "disputed", updatedAt: new Date() })
      .where(and(eq(receivables.deliveryProofId, proofId), eq(receivables.status, "awaiting_confirmation")));
    return p;
  });
}

export async function claimPaidByPayer(proofId: string) {
  const db = await getDb();
  await db
    .update(receivables)
    .set({ payerClaimedAt: new Date(), updatedAt: new Date() })
    .where(eq(receivables.deliveryProofId, proofId));
}

/**
 * Mídia só é servida publicamente se pertencer à prova do token.
 * withData=false confere o acesso sem ler os bytes (para responder 304 quando o navegador já tem a foto).
 */
export async function findPublicProofMedia(
  token: string,
  mediaId: string,
  withData = true,
): Promise<{ id: string; mime: string; storage: string; storageKey: string; data: Buffer | null } | null> {
  const r = await findProofByToken(token);
  if (!r || r.proof.revokedAt || !r.proof.photoIds.includes(mediaId)) return null;
  const db = await getDb();
  const where = and(eq(mediaAssets.id, mediaId), eq(mediaAssets.workshopId, r.workshop.id), isNull(mediaAssets.deletedAt));
  if (!withData) {
    const meta = await db.select({ id: mediaAssets.id, mime: mediaAssets.mime, storage: mediaAssets.storage, storageKey: mediaAssets.storageKey }).from(mediaAssets).where(where).limit(1);
    return meta[0] ? { ...meta[0], data: null } : null;
  }
  const rows = await db
    .select({ id: mediaAssets.id, mime: mediaAssets.mime, storage: mediaAssets.storage, storageKey: mediaAssets.storageKey, data: mediaAssets.data })
    .from(mediaAssets)
    .where(where)
    .limit(1);
  return rows[0] ?? null;
}

/* ───── Recibo do costureiro /r/[token] ───── */
export async function findSettlementByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const db = await getDb();
  const rows = await db
    .select({
      settlement: settlements,
      worker: { name: workers.name },
      workshop: { name: workshops.name, city: workshops.city, deletedAt: workshops.deletedAt },
    })
    .from(settlements)
    .innerJoin(workers, eq(workers.id, settlements.workerId))
    .innerJoin(workshops, eq(workshops.id, settlements.workshopId))
    .where(eq(settlements.publicToken, token))
    .limit(1);
  const r = rows[0];
  if (!r || r.workshop.deletedAt) return null;
  return r;
}

/* ───── Billing / webhooks ───── */
export async function recordWebhookEvent(e: { id: string; type: string; payload: unknown; workshopId: string | null }) {
  const db = await getDb();
  const rows = await db
    .insert(billingWebhookEvents)
    .values({ id: e.id, type: e.type, payload: e.payload as object, workshopId: e.workshopId })
    .onConflictDoNothing()
    .returning({ id: billingWebhookEvents.id });
  return rows.length > 0;
}

export async function markWebhookProcessed(id: string, error: string | null) {
  const db = await getDb();
  await db.update(billingWebhookEvents).set({ processedAt: new Date(), error }).where(eq(billingWebhookEvents.id, id));
}

export async function findSubscriptionByRefs(refs: { externalId?: string | null; subscriptionId?: string | null; checkoutId?: string | null }) {
  const db = await getDb();
  const conds = [
    refs.subscriptionId ? eq(subscriptions.abacateSubscriptionId, refs.subscriptionId) : undefined,
    refs.checkoutId ? eq(subscriptions.abacateCheckoutId, refs.checkoutId) : undefined,
    refs.externalId ? eq(subscriptions.externalId, refs.externalId) : undefined,
  ].filter(Boolean);
  for (const c of conds) {
    const rows = await db.select().from(subscriptions).where(c!).limit(1);
    if (rows[0]) return rows[0];
  }
  return null;
}

export async function updateSubscriptionById(id: string, set: Partial<typeof subscriptions.$inferInsert>) {
  const db = await getDb();
  await db.update(subscriptions).set({ ...set, updatedAt: new Date() }).where(eq(subscriptions.id, id));
}

/* ───── Marco Civil: logs de acesso ───── */
export async function insertAuditLog(row: typeof accessAuditLogs.$inferInsert) {
  const db = await getDb();
  await db.insert(accessAuditLogs).values(row);
}

/* ───── Rate limit (janela deslizante aproximada; regras em src/lib/rate-limit.ts) ───── */
/**
 * Conta +1 para a chave e decide. Um único UPSERT atômico (seguro entre instâncias serverless):
 * mesma janela → count + 1; janela seguinte → a atual vira prev_count; mais antiga → zera.
 * No SET do Postgres todas as expressões leem a linha ANTIGA, então a ordem das colunas não importa.
 */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number, nowMs = Date.now()): Promise<RateDecision> {
  const db = await getDb();
  const windowMs = windowSeconds * 1000;
  const startMs = windowStartFor(nowMs, windowSeconds);
  const windowStart = new Date(startMs);
  const previousStart = new Date(startMs - windowMs);
  const rows = await db
    .insert(rateLimits)
    .values({ key, windowStart, count: 1, prevCount: 0 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        prevCount: sql`CASE WHEN ${rateLimits.windowStart} = ${windowStart} THEN ${rateLimits.prevCount} WHEN ${rateLimits.windowStart} = ${previousStart} THEN ${rateLimits.count} ELSE 0 END`,
        count: sql`CASE WHEN ${rateLimits.windowStart} = ${windowStart} THEN ${rateLimits.count} + 1 ELSE 1 END`,
        windowStart,
      },
    })
    .returning({ count: rateLimits.count, prevCount: rateLimits.prevCount });
  const r = rows[0] ?? { count: 1, prevCount: 0 };
  return slidingWindowDecision({ prevCount: r.prevCount, count: r.count, elapsedMs: nowMs - startMs, windowMs, limit });
}

/** Atalho booleano (link público, OTP do modo dev, sync, upload): true = passou do limite. */
export async function hitRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return !(await consumeRateLimit(key, limit, windowSeconds)).allowed;
}

/** Limpeza (cron de retenção): contadores parados há mais de 2 dias não influenciam mais nada. */
export async function purgeStaleRateLimits(olderThan = new Date(Date.now() - 2 * 86_400_000)): Promise<number> {
  const db = await getDb();
  const rows = await db.delete(rateLimits).where(lt(rateLimits.windowStart, olderThan)).returning({ key: rateLimits.key });
  return rows.length;
}

/* ───── Parâmetros legais ───── */
export async function currentLegalParam(key: string, onISO: string): Promise<{ valueCents: number; validFrom: string; source: string | null } | null> {
  const fromEnv = key === "minimum_wage_monthly_cents" ? Number(process.env.MINIMUM_WAGE_MONTHLY_CENTS || 0) : 0;
  const db = await getDb();
  const rows = await db
    .select()
    .from(legalParams)
    .where(and(eq(legalParams.key, key), lte(legalParams.validFrom, onISO)))
    .orderBy(desc(legalParams.validFrom))
    .limit(1);
  const r = rows[0];
  if (r) return { valueCents: r.valueCents, validFrom: r.validFrom, source: r.source };
  if (fromEnv > 0) return { valueCents: fromEnv, validFrom: onISO, source: "env:MINIMUM_WAGE_MONTHLY_CENTS" };
  return null;
}

/* ───── Auth de desenvolvimento (sem Neon Auth) ───── */
export async function upsertDevCode(email: string, codeHash: string, expiresAt: Date) {
  const db = await getDb();
  await db
    .insert(devAuthCodes)
    .values({ email, codeHash, expiresAt, attempts: 0 })
    .onConflictDoUpdate({ target: devAuthCodes.email, set: { codeHash, expiresAt, attempts: 0 } });
}

export async function consumeDevCode(email: string, codeHash: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db.select().from(devAuthCodes).where(eq(devAuthCodes.email, email)).limit(1);
  const r = rows[0];
  if (!r || r.expiresAt < new Date() || r.attempts >= 5) return false;
  if (r.codeHash !== codeHash) {
    await db.update(devAuthCodes).set({ attempts: r.attempts + 1 }).where(eq(devAuthCodes.email, email));
    return false;
  }
  await db.delete(devAuthCodes).where(eq(devAuthCodes.email, email));
  return true;
}

/* ───── Crons ───── */
export async function purgeOldAuditLogs(olderThan: Date): Promise<number> {
  const db = await getDb();
  const rows = await db.delete(accessAuditLogs).where(lt(accessAuditLogs.occurredAt, olderThan)).returning({ id: accessAuditLogs.id });
  return rows.length;
}

/** Erros do sistema ficam 90 dias (dá tempo de investigar; depois não servem mais). */
export async function purgeOldErrorLogs(olderThan = new Date(Date.now() - 90 * 86_400_000)): Promise<number> {
  const db = await getDb();
  const rows = await db.delete(errorLogs).where(lt(errorLogs.occurredAt, olderThan)).returning({ id: errorLogs.id });
  return rows.length;
}

export async function hardDeleteWorkshops(deletedBefore: Date): Promise<number> {
  const db = await getDb();
  // fotos no Vercel Blob não somem em cascata com o banco: apaga lá também (LGPD)
  const blobs = await db
    .select({ key: mediaAssets.storageKey })
    .from(mediaAssets)
    .innerJoin(workshops, eq(workshops.id, mediaAssets.workshopId))
    .where(and(eq(mediaAssets.storage, "vercel-blob"), isNotNull(workshops.deletedAt), lt(workshops.deletedAt, deletedBefore)));
  await deleteBlobs(blobs.map((b) => b.key));
  const rows = await db
    .delete(workshops)
    .where(and(isNotNull(workshops.deletedAt), lt(workshops.deletedAt, deletedBefore)))
    .returning({ id: workshops.id });
  return rows.length;
}

export async function expireSubscriptions(now: Date): Promise<number> {
  const db = await getDb();
  // cortesia do admin vencida: volta para o plano grátis (sem cobrança, não há nada a esperar da AbacatePay)
  const grants = await db
    .select({ workshopId: subscriptions.workshopId })
    .from(subscriptions)
    .innerJoin(workshops, eq(workshops.id, subscriptions.workshopId))
    .where(and(isNotNull(subscriptions.grantedAt), lt(subscriptions.currentPeriodEnd, now), inArray(workshops.planStatus, ["active", "trialing"])));
  if (grants.length) {
    const ids = grants.map((g) => g.workshopId);
    await db.update(workshops).set({ planStatus: "free", updatedAt: now }).where(inArray(workshops.id, ids));
    await db.update(subscriptions).set({ status: "canceled", canceledAt: now, updatedAt: now }).where(inArray(subscriptions.workshopId, ids));
  }
  const due = await db
    .select({ workshopId: subscriptions.workshopId })
    .from(subscriptions)
    .innerJoin(workshops, eq(workshops.id, subscriptions.workshopId))
    .where(and(lt(subscriptions.currentPeriodEnd, now), inArray(workshops.planStatus, ["past_due", "canceled"])));
  if (due.length === 0) return grants.length;
  await db
    .update(workshops)
    .set({ planStatus: "read_only", updatedAt: now })
    .where(inArray(workshops.id, due.map((d) => d.workshopId)));
  return due.length + grants.length;
}

/* ───── Contadores da oficina (tabela workshops não tem workshop_id) ───── */
export async function incrementFreeBatches(workshopId: string) {
  const db = await getDb();
  await db
    .update(workshops)
    .set({ freeBatchesUsed: sql`${workshops.freeBatchesUsed} + 1`, updatedAt: new Date() })
    .where(and(eq(workshops.id, workshopId), inArray(workshops.planStatus, ["free", "pending_checkout"])));
}

export async function updateWorkshopRow(workshopId: string, set: Partial<typeof workshops.$inferInsert>) {
  const db = await getDb();
  const clean = { ...set } as Record<string, unknown>;
  delete clean.id;
  delete clean.planStatus;
  delete clean.freeBatchesUsed;
  await db.update(workshops).set({ ...clean, updatedAt: new Date() }).where(eq(workshops.id, workshopId));
}

export async function softDeleteWorkshop(workshopId: string) {
  const db = await getDb();
  await db.update(workshops).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(workshops.id, workshopId));
}
