import type { MetadataRoute } from "next";
import { appUrl } from "@/config/brand";
import { LOCALES } from "@/i18n/locales";

/** Páginas públicas em todos os idiomas, com o par de idioma indicado para os buscadores. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = appUrl();
  const pages = ["", "/entrar", "/privacidad", "/terminos", "/quienes-somos", "/accesibilidad"];
  const now = new Date();
  return pages.flatMap((p) =>
    LOCALES.map((l) => ({
      url: `${base}/${l}${p}`,
      lastModified: now,
      changeFrequency: p === "" ? ("weekly" as const) : ("monthly" as const),
      priority: p === "" ? 1 : 0.5,
      alternates: { languages: Object.fromEntries(LOCALES.map((x) => [x, `${base}/${x}${p}`])) },
    })),
  );
}
