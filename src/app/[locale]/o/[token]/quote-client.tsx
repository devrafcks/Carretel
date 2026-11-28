"use client";
/** Resposta do cliente ao orçamento: aceitar (nome + concordo) ou recusar (motivo opcional). */
import * as React from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { CircleCheck } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/card";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { respondQuoteAction, type PublicResult } from "@/app/public-actions";

export function QuoteResponse({ token }: { token: string }) {
  const t = useTranslations("quotePublic");
  const router = useRouter();
  const [mode, setMode] = React.useState<"accept" | "decline">("accept");
  const [name, setName] = React.useState("");
  const [agree, setAgree] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  const handle = (r: PublicResult, ok: string) => {
    if (r.ok) {
      setDone(ok);
      router.refresh();
    } else setError(r.error === "rate_limited" ? t("rateLimited") : r.error === "already" || r.error === "not_found" ? t("invalid") : t("error"));
  };

  if (done) {
    return (
      <Notice tone="success" icon={<CircleCheck />} role="status">
        <p className="font-semibold">{done}</p>
      </Notice>
    );
  }

  if (mode === "decline") {
    return (
      <form
        className="space-y-4 rounded-3xl border border-ink/[0.06] bg-card p-5 shadow-soft"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => handle(await respondQuoteAction(token, { accept: false, reason }), t("doneDeclined")));
        }}
      >
        <Field id="q-reason" label={t("declineReason")} error={error}>
          {(a) => <Textarea {...a} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline" disabled={pending}>
            {t("declineSend")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode("accept")}>
            {t("accept")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="space-y-4 rounded-3xl border border-ink/[0.06] bg-card p-5 shadow-soft"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) return setError(t("nameRequired"));
        if (!agree) return setError(t("agreeRequired"));
        setError(null);
        start(async () => handle(await respondQuoteAction(token, { accept: true, name, agree }), t("doneAccepted")));
      }}
    >
      <Field id="q-name" label={t("nameLabel")} error={error}>
        {(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" />}
      </Field>
      <label htmlFor="q-agree" className="flex cursor-pointer gap-3">
        <Checkbox id="q-agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>{t("agree")}</span>
      </label>
      <Button type="submit" size="lg" block disabled={pending}>
        {t("accept")}
      </Button>
      <Button type="button" variant="ghost" block onClick={() => setMode("decline")}>
        {t("decline")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("legal")}</p>
    </form>
  );
}
