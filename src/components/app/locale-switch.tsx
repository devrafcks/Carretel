"use client";
import * as React from "react";
import { DropdownMenu } from "radix-ui";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { Check, ChevronDown } from "@/components/icons";
import { Flag } from "@/components/brand/flags";
import { usePortalContainer } from "@/components/ui/use-portal-container";
import { LOCALES, LOCALE_INFO, isAppLocale } from "@/i18n/locales";
import { cn } from "@/lib/utils";

/**
 * Seletor de idioma: botão com a bandeira e a sigla; abre a lista com bandeira e o nome no próprio idioma.
 *
 * A troca é uma navegação COMPLETA (não client-side): o idioma faz parte do layout raiz
 * (<html lang>), e remontar a raiz no cliente depois que o widget de acessibilidade moveu
 * o #app para o wrapper dele gera NotFoundError no React. Recarregar a página é o caminho estável.
 * O link não leva o # da página (o servidor não o conhece e geraria erro de hidratação); ele entra na hora do clique.
 */
export function LocaleSwitch({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const raw = useLocale();
  const locale = isAppLocale(raw) ? raw : "es";
  const t = useTranslations("common");
  const pathname = usePathname();
  const search = useSearchParams();
  const container = usePortalContainer();
  const current = LOCALE_INFO[locale];

  const hrefFor = (next: string) => {
    const qs = search.toString();
    return `/${next}${pathname === "/" ? "" : pathname}${qs ? `?${qs}` : ""}`;
  };

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`${t("languageLabel")}: ${current.native}`}
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors data-[state=open]:border-ink/40",
          tone === "dark" ? "border-white/20 bg-white/10 text-white hover:border-white/40" : "border-ink/10 bg-card hover:border-ink/30",
          className,
        )}
      >
        <Flag code={current.flag} />
        <span>{current.short}</span>
        <ChevronDown aria-hidden="true" className="size-4 opacity-60" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={container}>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-[200] min-w-52 rounded-2xl border border-ink/[0.08] bg-card p-1.5 text-foreground shadow-lift"
        >
          <DropdownMenu.Label className="px-3 pb-1.5 pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("languageLabel")}</DropdownMenu.Label>
          {LOCALES.map((code) => {
            const info = LOCALE_INFO[code];
            const active = code === locale;
            return (
              <DropdownMenu.Item key={code} asChild>
                <a
                  href={hrefFor(code)}
                  hrefLang={code}
                  lang={code}
                  aria-current={active ? "true" : undefined}
                  onClick={(e) => {
                    if (active) return e.preventDefault();
                    e.preventDefault();
                    // navegação completa levando o # junto, para continuar no mesmo ponto da página
                    window.location.assign(hrefFor(code) + window.location.hash);
                  }}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-[0.9375rem] outline-none transition-colors data-[highlighted]:bg-mint-50",
                    active && "font-medium",
                  )}
                >
                  <Flag code={info.flag} />
                  <span className="flex-1">{info.native}</span>
                  {active ? <Check aria-hidden="true" className="size-4 text-vivid-strong" stroke={2} /> : <span className="text-xs text-muted-foreground">{info.short}</span>}
                </a>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
