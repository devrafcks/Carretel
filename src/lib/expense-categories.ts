/** Tipos de gasto do taller. Fica fora do schema para a tela (cliente) não carregar o drizzle no navegador. */
export const EXPENSE_CATEGORIES = ["rent", "energy", "supplies", "maintenance", "transport", "taxes", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
