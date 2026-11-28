"use client";
/** Orçamentos: criar, mandar pelo WhatsApp, copiar o link, transformar em corte e cancelar. */
import * as React from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { errorToast, withRef } from "@/components/app/error-toast";
import { Copy, FileInvoice, MessageCircle, Plus, Scissors, Trash2 } from "@/components/icons";
import { Link, useRouter } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge, type DomainTone } from "@/components/ui/status-badge";
import { cancelQuoteAction, convertQuoteAction, createQuoteAction } from "@/app/pro-actions";
import { formatBRL, parseMoneyInput, centsToInput } from "@/lib/money";
import { formatDate, todayISO } from "@/lib/dates";
import { quoteState, type QuoteStatus, type QuoteView } from "@/lib/quote";
import { cn, waLink } from "@/lib/utils";

export type QuoteItem = {
  id: string;
  clientName: string;
  clientPhone: string | null;
  link: string;
  reference: string | null;
  description: string | null;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  dueDate: string | null;
  validUntil: string;
  status: QuoteStatus;
  viewed: boolean;
  respondedAt: string | null;
  responderName: string | null;
  declineReason: string | null;
  batchId: string | null;
};
export type ClientOption = { id: string; name: string; usualReference: string | null; usualUnitPriceCents: number | null };

const TONE: Record<QuoteView, DomainTone> = { sent: "awaiting-confirmation", accepted: "paid", converted: "in-production", declined: "rework", canceled: "neutral", expired: "neutral" };
const VALID = [3, 7, 15, 30];

function useErr() {
  const t = useTranslations();
  return (code?: string) => (code && t.has(`errors.${code}`) ? t(`errors.${code}` as "errors.server_error") : t("common.errorGeneric"));
}

export function QuotesBoard({ locale, canWrite, quotes, clients, workshopName, baseUrl }: { locale: string; canWrite: boolean; quotes: QuoteItem[]; clients: ClientOption[]; workshopName: string; baseUrl: string }) {
  const t = useTranslations("quotes");
  const [creating, setCreating] = React.useState(false);
  const [filter, setFilter] = React.useState<"open" | "all">("open");
  const today = todayISO();
  const shown = quotes.filter((q) => filter === "all" || ["sent", "accepted"].includes(quoteState(q, today)));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {canWrite ? (
          <Button onClick={() => setCreating(true)} data-tour="quotes-new">
            <Plus aria-hidden="true" /> {t("new")}
          </Button>
        ) : null}
        <div role="group" aria-label={t("title")} className="ml-auto inline-flex rounded-full border border-ink/10 bg-card p-1">
          {(["open", "all"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("min-h-10 rounded-full px-4 text-sm", filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(`filters.${f}`)}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-ink/15 px-6 py-10 text-center text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((q) => (
            <QuoteCard key={q.id} q={q} locale={locale} canWrite={canWrite} workshopName={workshopName} />
          ))}
        </ul>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        {creating ? (
          <DialogContent title={t("new")} side="bottom" closeLabel={t("back")}>
            <QuoteForm clients={clients} locale={locale} baseUrl={baseUrl} onDone={() => setCreating(false)} />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function whatsappText(t: ReturnType<typeof useTranslations<"quotes">>, q: Pick<QuoteItem, "clientName" | "quantity" | "reference" | "unitPriceCents" | "totalCents" | "link">, workshop: string, locale: string) {
  return t("whatsappText", { client: q.clientName, workshop, quantity: q.quantity, ref: q.reference ? ` (${q.reference})` : "", price: formatBRL(q.unitPriceCents, locale), total: formatBRL(q.totalCents, locale), link: q.link });
}

function QuoteCard({ q, locale, canWrite, workshopName }: { q: QuoteItem; locale: string; canWrite: boolean; workshopName: string }) {
  const t = useTranslations("quotes");
  const router = useRouter();
  const errMsg = useErr();
  const [pending, start] = React.useTransition();
  const state = quoteState(q, todayISO());
  const d = (iso: string) => formatDate(iso, locale);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(q.link);
      toast.success(t("linkCopied"));
    } catch {
      window.prompt(t("copyLink"), q.link);
    }
  };

  return (
    <li className="flex flex-col rounded-3xl border border-ink/[0.06] bg-card p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-mint-100 text-accent-foreground">
          <FileInvoice aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{q.clientName}</p>
          <p className="text-sm text-muted-foreground">
            {[q.reference, `${q.quantity} × ${formatBRL(q.unitPriceCents, locale)}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <StatusBadge tone={TONE[state]} label={t(`status.${state}`)} className="shrink-0" />
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 rounded-2xl bg-mint-soft px-4 py-3">
        <div className="text-sm text-muted-foreground">
          <p>{t("validUntil", { date: d(q.validUntil) })}</p>
          {q.dueDate ? <p>{t("due", { date: d(q.dueDate) })}</p> : null}
          {q.viewed && state === "sent" ? <p className="text-foreground">{t("viewed")}</p> : null}
          {q.respondedAt && q.responderName ? <p className="text-foreground">{t("answered", { name: q.responderName, date: d(q.respondedAt) })}</p> : null}
          {q.declineReason ? <p className="text-foreground">{t("reason", { reason: q.declineReason })}</p> : null}
        </div>
        <p className="shrink-0 text-2xl font-light tabular-money">{formatBRL(q.totalCents, locale)}</p>
      </div>
      {canWrite ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {state === "accepted" ? (
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await convertQuoteAction(q.id);
                  if (!r.ok) return void errorToast(errMsg(r.error), r.ref);
                  toast.success(t("converted"));
                  router.push(`/lotes/${r.data!.batchId}`);
                })
              }
            >
              <Scissors aria-hidden="true" /> {t("convert")}
            </Button>
          ) : null}
          {q.batchId ? (
            <Link href={`/lotes/${q.batchId}`} className={buttonVariants({ variant: "outline" })}>
              {t("openBatch")}
            </Link>
          ) : null}
          {state === "sent" ? (
            <>
              <a href={waLink(q.clientPhone, whatsappText(t, q, workshopName, locale))} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "whatsapp" })}>
                <MessageCircle aria-hidden="true" /> {t("sendWhatsapp")}
              </a>
              <Button variant="outline" onClick={copy}>
                <Copy aria-hidden="true" /> {t("copyLink")}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto"
                aria-label={t("cancel")}
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(t("cancelConfirm"))) return;
                  start(async () => {
                    const r = await cancelQuoteAction(q.id);
                    if (!r.ok) return void errorToast(errMsg(r.error), r.ref);
                    toast.success(t("canceledToast"));
                    router.refresh();
                  });
                }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function QuoteForm({ clients, locale, baseUrl, onDone }: { clients: ClientOption[]; locale: string; baseUrl: string; onDone: () => void }) {
  const t = useTranslations("quotes");
  const tc = useTranslations("common");
  const router = useRouter();
  const errMsg = useErr();
  const [clientId, setClientId] = React.useState(clients[0]?.id ?? "");
  const [clientName, setClientName] = React.useState("");
  const [reference, setReference] = React.useState(clients[0]?.usualReference ?? "");
  const [description, setDescription] = React.useState("");
  const [quantity, setQuantity] = React.useState("");
  const [price, setPrice] = React.useState(clients[0]?.usualUnitPriceCents ? centsToInput(clients[0].usualUnitPriceCents) : "");
  const [dueDate, setDueDate] = React.useState("");
  const [validDays, setValidDays] = React.useState(7);
  const [errors, setErrors] = React.useState<Record<string, string | null>>({});
  const [pending, start] = React.useTransition();
  const qty = Number(quantity) || 0;
  const cents = parseMoneyInput(price) ?? 0;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const errs = {
          client: clientId || clientName.trim() ? null : tc("required"),
          quantity: qty > 0 ? null : tc("required"),
          price: cents > 0 ? null : tc("required"),
        };
        setErrors(errs);
        if (Object.values(errs).some(Boolean)) return;
        start(async () => {
          const r = await createQuoteAction({ clientId: clientId || null, clientName: clientId ? null : clientName, reference: reference || null, description: description || null, quantity: qty, unitPriceCents: cents, dueDate: dueDate || null, validDays });
          if (!r.ok) return setErrors({ price: withRef(errMsg(r.error), r.ref) });
          // já deixa o link copiado para colar no WhatsApp
          await navigator.clipboard?.writeText(`${baseUrl}/${locale}/o/${r.data!.token}`).catch(() => null);
          toast.success(t("saved"));
          onDone();
          router.refresh();
        });
      }}
    >
      <Field id="qt-client" label={t("client")} error={errors.client}>
        {(a) => (
          <Select
            {...a}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              const c = clients.find((x) => x.id === e.target.value);
              if (c?.usualReference && !reference) setReference(c.usualReference);
              if (c?.usualUnitPriceCents && !price) setPrice(centsToInput(c.usualUnitPriceCents));
            }}
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="">{t("clientOther")}</option>
          </Select>
        )}
      </Field>
      {!clientId ? (
        <Field id="qt-client-name" label={t("clientNew")} error={errors.client}>
          {(a) => <Input {...a} value={clientName} onChange={(e) => setClientName(e.target.value)} maxLength={120} autoComplete="off" />}
        </Field>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="qt-ref" label={t("reference")} optional={tc("optional")}>
          {(a) => <Input {...a} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className="font-mono" />}
        </Field>
        <Field id="qt-due" label={t("dueDate")} optional={tc("optional")}>
          {(a) => <Input {...a} type="date" min={todayISO()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />}
        </Field>
      </div>
      <Field id="qt-desc" label={t("description")} optional={tc("optional")}>
        {(a) => <Input {...a} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} placeholder={t("descriptionPlaceholder")} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="qt-qty" label={t("quantity")} error={errors.quantity}>
          {(a) => <Input {...a} inputMode="numeric" pattern="[0-9]*" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 7))} className="tabular-money text-lg" />}
        </Field>
        <Field id="qt-price" label={t("unitPrice")} error={errors.price} hint={<Link href="/calculadora" className="text-sm underline underline-offset-4">{t("fairPrice")}</Link>}>
          {(a) => <Input {...a} inputMode="decimal" placeholder="0,00" value={price} onChange={(e) => setPrice(e.target.value)} className="tabular-money text-lg" />}
        </Field>
      </div>
      <fieldset>
        <legend className="text-[0.9375rem] font-medium">{t("validDays")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {VALID.map((n) => (
            <button key={n} type="button" aria-pressed={validDays === n} onClick={() => setValidDays(n)} className={cn("min-h-11 rounded-full border px-4 text-sm", validDays === n ? "border-primary bg-primary text-primary-foreground" : "border-ink/15 bg-card hover:border-ink/40")}>
              {t("validOption", { count: n })}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex items-baseline justify-between rounded-2xl bg-mint-soft px-4 py-3" aria-live="polite">
        <span className="font-medium">{t("total")}</span>
        <span className="text-2xl font-light tabular-money">{formatBRL(qty * cents, locale)}</span>
      </div>
      <Button type="submit" size="lg" block disabled={pending}>
        {pending ? tc("saving") : t("save")}
      </Button>
    </form>
  );
}
