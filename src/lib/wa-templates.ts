/**
 * Templates de WhatsApp (educados e firmes, singular, sem acusar). Idioma = do contratante / do costureiro.
 * Os 5 idiomas do app; idioma desconhecido cai para o português.
 */
import { formatBRL } from "./money";
import { sortSizes } from "./utils";
import type { AppLocale } from "@/i18n/locales";

type Loc = AppLocale;

function gridText(grid: Record<string, number> | null | undefined): string {
  if (!grid) return "";
  const parts = sortSizes(grid).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`);
  return parts.length ? ` (${parts.join(" · ")})` : "";
}

const pick = <T,>(loc: Loc, m: Record<Loc, T>): T => m[loc] ?? m["pt-BR"];
const money = (c: number) => formatBRL(c, "pt-BR");

export function proofMessage(loc: Loc, d: { client: string; workshop: string; quantity: number; reference: string | null; grid?: Record<string, number> | null; amountCents: number; url: string }) {
  const amount = money(d.amountCents);
  const g = gridText(d.grid);
  const r = d.reference;
  return pick(loc, {
    es: `¡Hola, ${d.client}! Le escribe ${d.workshop}. Hoy entregamos ${d.quantity} piezas${r ? ` de la ref. ${r}` : ""}${g}. Valor: ${amount}. Por favor, confirme el recibimiento en este enlace: ${d.url}. ¡Gracias!`,
    "pt-BR": `Olá, ${d.client}! Aqui é o ${d.workshop}. Entregamos hoje ${d.quantity} peças${r ? ` da ref. ${r}` : ""}${g}. Valor: ${amount}. Por favor, confirme o recebimento neste link: ${d.url}. Obrigado!`,
    en: `Hi, ${d.client}! This is ${d.workshop}. Today we delivered ${d.quantity} pieces${r ? ` of ref. ${r}` : ""}${g}. Amount: ${amount}. Please confirm receipt at this link: ${d.url}. Thank you!`,
    fr: `Bonjour ${d.client} ! Ici ${d.workshop}. Nous avons livré aujourd'hui ${d.quantity} pièces${r ? ` de la réf. ${r}` : ""}${g}. Montant : ${amount}. Merci de confirmer la réception sur ce lien : ${d.url}. Merci !`,
    ko: `안녕하세요, ${d.client}님! ${d.workshop}입니다. 오늘 ${r ? `품번 ${r} ` : ""}${d.quantity}장을 납품했습니다${g}. 금액: ${amount}. 이 링크에서 수령을 확인해 주세요: ${d.url}. 감사합니다!`,
  });
}

export function proofReminderMessage(loc: Loc, d: { client: string; workshop: string; amountCents: number; deliveredOn: string; url: string }) {
  const amount = money(d.amountCents);
  return pick(loc, {
    es: `¡Hola, ${d.client}! Le escribe ${d.workshop}. Le reenvío el comprobante de la entrega del ${d.deliveredOn} (${amount}). Cuando pueda, confirme el recibimiento en este enlace: ${d.url}. ¡Gracias!`,
    "pt-BR": `Olá, ${d.client}! Aqui é o ${d.workshop}. Reenvio o comprovante da entrega de ${d.deliveredOn} (${amount}). Quando puder, confirme o recebimento neste link: ${d.url}. Obrigado!`,
    en: `Hi, ${d.client}! This is ${d.workshop}. I'm resending the receipt for the delivery on ${d.deliveredOn} (${amount}). When you can, please confirm receipt at this link: ${d.url}. Thank you!`,
    fr: `Bonjour ${d.client} ! Ici ${d.workshop}. Je vous renvoie le reçu de la livraison du ${d.deliveredOn} (${amount}). Quand vous pourrez, confirmez la réception sur ce lien : ${d.url}. Merci !`,
    ko: `안녕하세요, ${d.client}님! ${d.workshop}입니다. ${d.deliveredOn} 납품(${amount}) 영수증을 다시 보내드립니다. 시간 되실 때 이 링크에서 수령을 확인해 주세요: ${d.url}. 감사합니다!`,
  });
}

export function chargeMessage(loc: Loc, d: { client: string; amountCents: number; deliveredOn: string; days: number; pix: string | null; url: string }) {
  const amount = money(d.amountCents);
  const n = d.days;
  const pix = d.pix;
  return pick(loc, {
    es: `¡Hola, ${d.client}! Le escribo para recordarle el pago de ${amount} de la entrega del ${d.deliveredOn} (hace ${n} ${n === 1 ? "día" : "días"}).${pix ? ` Pix copia y pega: ${pix}.` : ""} Comprobante: ${d.url}. ¡Gracias!`,
    "pt-BR": `Olá, ${d.client}! Passando para lembrar do pagamento de ${amount} da entrega de ${d.deliveredOn} (há ${n} ${n === 1 ? "dia" : "dias"}).${pix ? ` Pix copia e cola: ${pix}.` : ""} Comprovante: ${d.url}.`,
    en: `Hi, ${d.client}! Just a reminder about the payment of ${amount} for the delivery on ${d.deliveredOn} (${n} ${n === 1 ? "day" : "days"} ago).${pix ? ` Pix copy and paste: ${pix}.` : ""} Receipt: ${d.url}. Thank you!`,
    fr: `Bonjour ${d.client} ! Petit rappel pour le paiement de ${amount} de la livraison du ${d.deliveredOn} (il y a ${n} ${n === 1 ? "jour" : "jours"}).${pix ? ` Pix copier-coller : ${pix}.` : ""} Reçu : ${d.url}. Merci !`,
    ko: `안녕하세요, ${d.client}님! ${d.deliveredOn} 납품 대금 ${amount} 결제를 안내드립니다 (${n}일 경과).${pix ? ` Pix 복사·붙여넣기: ${pix}.` : ""} 영수증: ${d.url}. 감사합니다!`,
  });
}

export function receiptMessage(loc: Loc, d: { worker: string; grossCents: number; advancesCents: number; netCents: number; url: string }) {
  const g = money(d.grossCents);
  const a = money(d.advancesCents);
  const n = money(d.netCents);
  return pick(loc, {
    es: `${d.worker}, su pago de la semana: producción ${g} − adelantos ${a} = ${n}. Detalle: ${d.url}`,
    "pt-BR": `${d.worker}, seu acerto da semana: produção ${g} − vales ${a} = ${n}. Detalhe: ${d.url}`,
    en: `${d.worker}, your weekly pay: output ${g} − advances ${a} = ${n}. Details: ${d.url}`,
    fr: `${d.worker}, votre paie de la semaine : production ${g} − avances ${a} = ${n}. Détail : ${d.url}`,
    ko: `${d.worker}님, 이번 주 정산: 생산 ${g} − 가불 ${a} = ${n}. 상세: ${d.url}`,
  });
}

/* ───── Lembrete de cobrança (várias entregas de um cliente, tom gentil ou firme) ───── */
export type ReminderTone = "gentle" | "firm";

export interface ReminderItem {
  deliveredOn: string; // já formatada (dd/mm)
  quantity: number | null;
  reference: string | null;
  amountCents: number;
  url: string;
}

type ReminderCopy = {
  pieces: (n: number) => string;
  receipt: string;
  pix: string;
  gentle: (x: { client: string; workshop: string; one: boolean; list: string; total: string; pix: string }) => string;
  firm: (x: { client: string; workshop: string; one: boolean; list: string; total: string; pix: string; days: number }) => string;
};

const REMINDER: Record<Loc, ReminderCopy> = {
  es: {
    pieces: (n) => `${n} piezas`,
    receipt: "Comprobante",
    pix: "Pix copia y pega",
    gentle: (x) => `¡Hola, ${x.client}! Le escribe ${x.workshop}. Le paso el resumen ${x.one ? "de la entrega pendiente de pago" : "de las entregas pendientes de pago"}:\n\n${x.list}\n\nTotal: ${x.total}${x.pix}\n\nCualquier duda, me avisa. ¡Muchas gracias!`,
    firm: (x) => `Hola, ${x.client}. Le escribe ${x.workshop}. ${x.one ? "La entrega de abajo está pendiente" : "Las entregas de abajo están pendientes"} de pago${x.days > 0 ? ` hace ${x.days} ${x.days === 1 ? "día" : "días"}` : ""}:\n\n${x.list}\n\nTotal pendiente: ${x.total}${x.pix}\n\nLe pido que haga el pago hoy. Si ya pagó, por favor envíeme el comprobante.`,
  },
  "pt-BR": {
    pieces: (n) => `${n} peças`,
    receipt: "Comprovante",
    pix: "Pix copia e cola",
    gentle: (x) => `Olá, ${x.client}! Aqui é o ${x.workshop}. Segue o resumo ${x.one ? "da entrega em aberto" : "das entregas em aberto"}:\n\n${x.list}\n\nTotal: ${x.total}${x.pix}\n\nQualquer dúvida, é só chamar. Obrigado!`,
    firm: (x) => `Olá, ${x.client}. Aqui é o ${x.workshop}. ${x.one ? "A entrega abaixo está" : "As entregas abaixo estão"} sem pagamento${x.days > 0 ? ` há ${x.days} ${x.days === 1 ? "dia" : "dias"}` : ""}:\n\n${x.list}\n\nTotal em aberto: ${x.total}${x.pix}\n\nPeço que o pagamento seja feito hoje. Se já pagou, por favor me envie o comprovante.`,
  },
  en: {
    pieces: (n) => `${n} pieces`,
    receipt: "Receipt",
    pix: "Pix copy and paste",
    gentle: (x) => `Hi, ${x.client}! This is ${x.workshop}. Here's the summary of ${x.one ? "the unpaid delivery" : "the unpaid deliveries"}:\n\n${x.list}\n\nTotal: ${x.total}${x.pix}\n\nAny questions, just let me know. Thank you!`,
    firm: (x) => `Hello, ${x.client}. This is ${x.workshop}. ${x.one ? "The delivery below has" : "The deliveries below have"} been unpaid${x.days > 0 ? ` for ${x.days} ${x.days === 1 ? "day" : "days"}` : ""}:\n\n${x.list}\n\nOutstanding total: ${x.total}${x.pix}\n\nPlease make the payment today. If you've already paid, please send me the receipt.`,
  },
  fr: {
    pieces: (n) => `${n} pièces`,
    receipt: "Reçu",
    pix: "Pix copier-coller",
    gentle: (x) => `Bonjour ${x.client} ! Ici ${x.workshop}. Voici le récapitulatif ${x.one ? "de la livraison non payée" : "des livraisons non payées"} :\n\n${x.list}\n\nTotal : ${x.total}${x.pix}\n\nPour toute question, n'hésitez pas. Merci beaucoup !`,
    firm: (x) => `Bonjour ${x.client}. Ici ${x.workshop}. ${x.one ? "La livraison ci-dessous n'est pas payée" : "Les livraisons ci-dessous ne sont pas payées"}${x.days > 0 ? ` depuis ${x.days} ${x.days === 1 ? "jour" : "jours"}` : ""} :\n\n${x.list}\n\nTotal restant : ${x.total}${x.pix}\n\nMerci d'effectuer le paiement aujourd'hui. Si vous avez déjà payé, envoyez-moi le reçu s'il vous plaît.`,
  },
  ko: {
    pieces: (n) => `${n}장`,
    receipt: "영수증",
    pix: "Pix 복사·붙여넣기",
    gentle: (x) => `안녕하세요, ${x.client}님! ${x.workshop}입니다. ${x.one ? "미결제 납품" : "미결제 납품 내역"}을 정리해 보내드립니다:\n\n${x.list}\n\n합계: ${x.total}${x.pix}\n\n궁금한 점은 언제든 말씀해 주세요. 감사합니다!`,
    firm: (x) => `안녕하세요, ${x.client}님. ${x.workshop}입니다. 아래 ${x.one ? "납품이" : "납품들이"}${x.days > 0 ? ` ${x.days}일째` : ""} 결제되지 않았습니다:\n\n${x.list}\n\n미결제 합계: ${x.total}${x.pix}\n\n오늘 결제 부탁드립니다. 이미 결제하셨다면 영수증을 보내 주세요.`,
  },
};

/**
 * Mensagem pronta para a oficina mandar pelo próprio WhatsApp (copiar ou wa.me). Sem envio automático.
 * Uma linha por entrega (data, peças, ref., valor, link do comprovante), total e Pix copia e cola.
 */
export function reminderMessage(
  loc: Loc,
  tone: ReminderTone,
  d: { client: string; workshop: string; items: ReminderItem[]; totalCents: number; oldestDays: number; pix: string | null },
): string {
  const c = pick(loc, REMINDER);
  const line = (i: ReminderItem) => {
    const pcs = i.quantity ? ` · ${c.pieces(i.quantity)}` : "";
    const ref = i.reference ? ` · ref. ${i.reference}` : "";
    return `• ${i.deliveredOn}${pcs}${ref} · ${money(i.amountCents)}\n  ${c.receipt}: ${i.url}`;
  };
  const x = {
    client: d.client,
    workshop: d.workshop,
    one: d.items.length === 1,
    list: d.items.map(line).join("\n"),
    total: money(d.totalCents),
    pix: d.pix ? `\n\n${c.pix}:\n${d.pix}` : "",
    days: d.oldestDays,
  };
  return tone === "gentle" ? c.gentle(x) : c.firm(x);
}
