/**
 * Agenda e capacidade (puro, sem banco): no ritmo atual da equipe, cada corte aberto fica pronto quando?
 *
 * - Ritmo = média de peças lançadas por dia trabalhado nos últimos dias (domingo não conta como dia útil).
 * - Trabalho que falta num corte = para cada operação, quantidade - peças já lançadas nela.
 *   Corte sem operação cadastrada conta como uma operação só (quantidade - entregue). Corte "pronto" não falta nada.
 * - A fila segue o prazo mais perto primeiro (cortes sem prazo vão para o fim, pela ordem de chegada).
 */
import { addDaysISO, daysBetween } from "@/lib/dates";

export type ScheduleStatus = "on_track" | "tight" | "late" | "no_due" | "unknown";

export interface OpenBatch {
  id: string;
  quantity: number;
  dueDate: string | null;
  status: string;
  createdAt: string;
  /** peças lançadas por operação do corte (vazio = corte sem operação cadastrada) */
  producedByOp: number[];
  delivered: number;
}

/** Mínimo de dias com produção para confiar no ritmo. */
export const MIN_WORKDAYS = 3;

/** Peças por dia trabalhado (só dias com produção). null quando há poucos dias para estimar. */
export function dailyThroughput(daily: { day: string; pieces: number }[], minDays = MIN_WORKDAYS): number | null {
  const worked = daily.filter((d) => d.pieces > 0);
  if (worked.length < minDays) return null;
  return Math.round(worked.reduce((a, d) => a + d.pieces, 0) / worked.length);
}

/** Trabalho que ainda falta no corte, em "peças-operação" (a mesma unidade do ritmo). */
export function remainingUnits(b: Pick<OpenBatch, "quantity" | "status" | "producedByOp" | "delivered">): number {
  if (b.status === "ready") return 0;
  if (b.producedByOp.length === 0) return Math.max(0, b.quantity - b.delivered);
  return b.producedByOp.reduce((a, done) => a + Math.max(0, b.quantity - done), 0);
}

const isSunday = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay() === 0;

/** Soma `n` dias úteis (segunda a sábado) a uma data. n = 0 devolve a própria data (ou a segunda, se cair no domingo). */
export function addWorkdays(iso: string, n: number): string {
  let d = iso;
  while (isSunday(d)) d = addDaysISO(d, 1);
  let left = n;
  while (left > 0) {
    d = addDaysISO(d, 1);
    if (!isSunday(d)) left--;
  }
  return d;
}

export interface Planned {
  id: string;
  remaining: number;
  /** data estimada de término (null sem ritmo para estimar) */
  finishOn: string | null;
  status: ScheduleStatus;
  /** dias de folga até o prazo (negativo = atraso previsto) */
  slackDays: number | null;
}

/** Ordem da fila: prazo mais perto primeiro; sem prazo no fim, por ordem de chegada. */
export function queueOrder<T extends Pick<OpenBatch, "dueDate" | "createdAt">>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

/**
 * Planeja a fila no ritmo informado. Hoje conta como dia de trabalho (o que sobra do dia é ignorado:
 * a estimativa termina no fim do dia útil em que o acumulado passa do ritmo).
 */
export function planSchedule(batches: OpenBatch[], perDay: number | null, today: string): Planned[] {
  let acc = 0;
  return queueOrder(batches).map((b) => {
    const remaining = remainingUnits(b);
    acc += remaining;
    if (!perDay || perDay <= 0) {
      return { id: b.id, remaining, finishOn: null, status: b.dueDate ? "unknown" : "no_due", slackDays: null };
    }
    // corte sem nada a fazer (pronto) fica para hoje; os outros terminam no dia em que o acumulado da fila fecha
    const days = remaining === 0 ? 0 : Math.ceil(acc / perDay) - 1;
    const finishOn = addWorkdays(today, days);
    if (!b.dueDate) return { id: b.id, remaining, finishOn, status: "no_due", slackDays: null };
    const slack = daysBetween(finishOn, b.dueDate);
    const status: ScheduleStatus = slack < 0 ? "late" : slack <= 1 ? "tight" : "on_track";
    return { id: b.id, remaining, finishOn, status, slackDays: slack };
  });
}

/**
 * "Cabe mais um corte?": se entrar agora um corte de `quantity` peças (× `ops` operações) com prazo `dueDate`,
 * quando fica pronto e se atrasa algum corte que já estava no prazo.
 */
export function simulateNewBatch(
  batches: OpenBatch[],
  perDay: number | null,
  today: string,
  next: { quantity: number; ops: number; dueDate: string | null },
): { finishOn: string | null; status: ScheduleStatus; slackDays: number | null; newlyLate: string[] } {
  const candidate: OpenBatch = {
    id: "__new__",
    quantity: next.quantity,
    dueDate: next.dueDate,
    status: "received",
    createdAt: "9999-12-31",
    producedByOp: Array.from({ length: Math.max(1, next.ops) }, () => 0),
    delivered: 0,
  };
  const before = new Map(planSchedule(batches, perDay, today).map((p) => [p.id, p.status]));
  const after = planSchedule([...batches, candidate], perDay, today);
  const mine = after.find((p) => p.id === "__new__")!;
  const newlyLate = after.filter((p) => p.id !== "__new__" && p.status === "late" && before.get(p.id) !== "late").map((p) => p.id);
  return { finishOn: mine.finishOn, status: mine.status, slackDays: mine.slackDays, newlyLate };
}
