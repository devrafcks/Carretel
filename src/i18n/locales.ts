/**
 * Idiomas do Carretel (lista única: rotas, seletor, metadados e formatação).
 * es e pt-BR são os idiomas de origem; en, fr e ko caem para o pt-BR em qualquer texto que faltar.
 * Sem "server-only": o seletor (cliente) também usa esta lista.
 */
export const LOCALES = ["es", "pt-BR", "en", "fr", "ko"] as const;
export type AppLocale = (typeof LOCALES)[number];

export type FlagCode = "bo" | "br" | "us" | "fr" | "kr";

export interface LocaleInfo {
  code: AppLocale;
  /** nome no próprio idioma (o seletor mostra assim, como em todo site multilíngue) */
  native: string;
  short: string;
  flag: FlagCode;
  /** localidade do Intl para datas e dinheiro */
  intl: string;
}

export const LOCALE_INFO: Record<AppLocale, LocaleInfo> = {
  es: { code: "es", native: "Español", short: "ES", flag: "bo", intl: "es-BO" },
  "pt-BR": { code: "pt-BR", native: "Português", short: "PT", flag: "br", intl: "pt-BR" },
  en: { code: "en", native: "English", short: "EN", flag: "us", intl: "en-US" },
  fr: { code: "fr", native: "Français", short: "FR", flag: "fr", intl: "fr-FR" },
  ko: { code: "ko", native: "한국어", short: "KO", flag: "kr", intl: "ko-KR" },
};

export function isAppLocale(v: unknown): v is AppLocale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Localidade do Intl para um idioma do app (desconhecido = pt-BR). */
export function intlLocale(locale: string): string {
  return isAppLocale(locale) ? LOCALE_INFO[locale].intl : "pt-BR";
}
