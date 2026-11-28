"use client";
import * as React from "react";

// o vlibras.gov.br/app redireciona para este endereço (versão oficial fixa no jsDelivr); carregar direto evita o redirect
const ROOT = "https://cdn.jsdelivr.net/gh/spbgovbr-vlibras/vlibras-portal@v7.12.3/app";
const STYLE_ID = "carretel-vlibras-position";

/* No painel do computador a barra lateral fixa (w-64) ocupa a esquerda: o botão fica logo depois dela. */
const RAIL_CSS = `@media (min-width: 1024px) { #vlibras-access { left: 16rem !important; } }`;

declare global {
  interface Window {
    VLibras?: { Widget: new (opts: string | { rootPath: string; position?: string; opacity?: number }) => unknown };
    __carretelVLibras?: boolean;
  }
}

/**
 * Tradutor de Libras do governo (VLibras) na lateral ESQUERDA, no meio da altura (position "L"):
 * o SeeB fica nos cantos de baixo, então os dois nunca ficam um em cima do outro.
 * O contêiner nasce fora da árvore do React (o plugin mexe no DOM) e o script só carrega com a página
 * ociosa, para não pesar no primeiro carregamento.
 */
export function VLibras() {
  React.useEffect(() => {
    if (!window.__carretelVLibras) {
      window.__carretelVLibras = true;
      const box = document.createElement("div");
      box.setAttribute("vw", "");
      box.className = "enabled";
      box.innerHTML = '<div vw-access-button class="active"></div><div vw-plugin-wrapper><div class="vw-plugin-top-wrapper"></div></div>';
      document.body.appendChild(box);

      const load = () => {
        const script = document.createElement("script");
        script.src = `${ROOT}/vlibras-plugin.js`;
        script.async = true;
        script.onload = () => {
          try {
            new window.VLibras!.Widget({ rootPath: ROOT, position: "L", opacity: 1 });
            // o plugin monta o botão no "load" da janela; a página já carregou, então avisamos
            window.dispatchEvent(new Event("load"));
          } catch {
            /* sem VLibras (bloqueado/offline): o resto do app segue normal */
          }
        };
        document.body.appendChild(script);
      };
      const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
      if (w.requestIdleCallback) w.requestIdleCallback(load);
      else window.setTimeout(load, 1500);
    }

    // o botão vive num shadow DOM do plugin: o deslocamento da barra lateral é aplicado lá dentro,
    // e conferido de tempos em tempos porque a pessoa navega entre site (sem barra) e painel (com barra)
    const sync = () => {
      const root = document.getElementById("vlibras-access-wrapper")?.shadowRoot;
      if (!root) return;
      const rail = Boolean(document.querySelector("[data-side-rail]"));
      const style = root.getElementById(STYLE_ID);
      if (rail && !style) {
        const s = document.createElement("style");
        s.id = STYLE_ID;
        s.textContent = RAIL_CSS;
        root.appendChild(s);
      } else if (!rail && style) style.remove();
    };
    const timer = window.setInterval(sync, 1500);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
