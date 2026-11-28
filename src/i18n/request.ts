import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";

type Messages = Record<string, unknown>;

/** Mescla profunda: o idioma escolhido por cima do pt-BR (texto que faltar aparece em português, nunca a chave crua). */
function merge(base: Messages, over: Messages): Messages {
  const out: Messages = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" && !Array.isArray(b) ? merge(b as Messages, v as Messages) : v;
  }
  return out;
}

const cache = new Map<string, Messages>();

async function messagesFor(locale: string): Promise<Messages> {
  const hit = cache.get(locale);
  if (hit) return hit;
  const own = (await import(`../messages/${locale}.json`)).default as Messages;
  const msgs = locale === "es" || locale === "pt-BR" ? own : merge((await import("../messages/pt-BR.json")).default as Messages, own);
  cache.set(locale, msgs);
  return msgs;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    timeZone: "America/Sao_Paulo",
    messages: await messagesFor(locale),
  };
});
