/**
 * Bandeiras em SVG (emoji de bandeira não aparece no Windows: vira só "BR", "US"…).
 * Desenho simplificado para 20–24px, com contorno suave para a branca não sumir no fundo claro.
 */
import { FLAG_HEX as C } from "@/config/flag-colors";
import type { FlagCode } from "@/i18n/locales";
import { cn } from "@/lib/utils";

export function Flag({ code, className }: { code: FlagCode; className?: string }) {
  return (
    <svg viewBox="0 0 30 20" aria-hidden="true" className={cn("h-[0.9rem] w-[1.35rem] shrink-0 overflow-hidden rounded-[3px] ring-1 ring-ink/15", className)}>
      {code === "bo" ? (
        <>
          <rect width="30" height="20" fill={C.boRed} />
          <rect y="6.67" width="30" height="6.67" fill={C.boYellow} />
          <rect y="13.33" width="30" height="6.67" fill={C.boGreen} />
        </>
      ) : code === "br" ? (
        <>
          <rect width="30" height="20" fill={C.brGreen} />
          <path d="M15 2.5 27 10 15 17.5 3 10z" fill={C.brYellow} />
          <circle cx="15" cy="10" r="4.6" fill={C.brBlue} />
          <path d="M10.6 9.1c3-.9 6.3-.6 8.9.9" stroke={C.white} strokeWidth="0.9" fill="none" />
        </>
      ) : code === "us" ? (
        <>
          <rect width="30" height="20" fill={C.white} />
          {[0, 2, 4, 6, 8, 10, 12].map((i) => (
            <rect key={i} y={(i * 20) / 13} width="30" height={20 / 13} fill={C.usRed} />
          ))}
          <rect width="12" height={(7 * 20) / 13} fill={C.usBlue} />
        </>
      ) : code === "fr" ? (
        <>
          <rect width="10" height="20" fill={C.frBlue} />
          <rect x="10" width="10" height="20" fill={C.white} />
          <rect x="20" width="10" height="20" fill={C.frRed} />
        </>
      ) : (
        <>
          <rect width="30" height="20" fill={C.white} />
          <path d="M11.2 10a3.8 3.8 0 0 1 7.6 0z" fill={C.krRed} />
          <path d="M11.2 10a3.8 3.8 0 0 0 7.6 0z" fill={C.krBlue} />
          <g stroke={C.black} strokeWidth="0.9">
            <path d="M5 4.5 7.5 2.6M5.6 5.3l2.5-1.9M6.2 6.1l2.5-1.9" />
            <path d="M21.3 13.9l2.5 1.9M21.9 13.1l2.5 1.9M22.5 12.3l2.5 1.9" />
            <path d="M21.3 6.1l2.5-1.9M21.9 6.9l2.5-1.9M22.5 7.7l2.5-1.9" />
            <path d="M5 15.5l2.5 1.9M5.6 14.7l2.5 1.9M6.2 13.9l2.5 1.9" />
          </g>
        </>
      )}
    </svg>
  );
}
