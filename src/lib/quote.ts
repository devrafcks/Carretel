/** Orçamento com aceite (puro): situação efetiva e regras de resposta. */
export type QuoteStatus = "sent" | "accepted" | "declined" | "converted" | "canceled";
export type QuoteView = QuoteStatus | "expired";

/** Enviado e passou da validade = vencido (o cliente não consegue mais aceitar). */
export function quoteState(q: { status: QuoteStatus; validUntil: string }, today: string): QuoteView {
  if (q.status === "sent" && q.validUntil < today) return "expired";
  return q.status;
}

/** O cliente só responde orçamento enviado e dentro da validade. */
export function canRespond(q: { status: QuoteStatus; validUntil: string }, today: string): boolean {
  return quoteState(q, today) === "sent";
}

/** Só orçamento aceito vira corte (e só uma vez). */
export function canConvert(q: { status: QuoteStatus; batchId: string | null }): boolean {
  return q.status === "accepted" && !q.batchId;
}

/** Taxa de aceite (respondidos), em %. null sem respostas. */
export function acceptRate(list: { status: QuoteStatus }[]): number | null {
  const accepted = list.filter((q) => q.status === "accepted" || q.status === "converted").length;
  const answered = accepted + list.filter((q) => q.status === "declined").length;
  return answered ? Math.round((accepted / answered) * 100) : null;
}
