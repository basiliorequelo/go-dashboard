import { apiHeaders } from "./auth";

export type VatMode = "NONE" | "INCLUDED" | "EXCLUDED";

export type FixedExpense = {
  id: string;
  name: string;
  category: string;
  monthlyAmount: number;
  vatMode: VatMode;
  vatRate: number;
  active: boolean;
  custom?: boolean;
  validFrom?: string;
  validToExclusive?: string;
};

const FIXED_EXPENSES_STORAGE_KEY = "go-direction-fixed-expenses-v1";
const OPEN_ENDED_FROM_2026_MIGRATION_KEY =
  "go-direction-fixed-expenses-open-ended-from-2026-v1";
export const FIXED_EXPENSES_VALID_FROM = "2026-01-01";

const recoveredExpenses = [
  ["default-1", "Alquiler / local", "Local", 700, "NONE"],
  ["default-2", "Electricidad", "Suministros", 80, "NONE"],
  ["default-3", "Agua y otros suministros", "Suministros", 10, "NONE"],
  ["default-4", "Internet", "Comunicaciones", 40, "INCLUDED"],
  ["default-5", "Telefonía", "Comunicaciones", 300, "INCLUDED"],
  ["default-6", "Gestoría / asesoría", "Administración", 360, "INCLUDED"],
  ["default-7", "Seguros", "Seguros", 500, "INCLUDED"],
  ["default-8", "Software y suscripciones", "Tecnología", 700, "INCLUDED"],
  ["default-9", "Mantenimiento", "Operaciones", 50, "NONE"],
  ["custom-cleaning", "Limpieza", "Personalizado", 150, "INCLUDED"],
  ["custom-edelmira", "Edelmira", "Personal Call Center", 730, "NONE"],
  ["custom-maria-jose", "Maria Jose", "Personal Call Center", 730, "NONE"],
  ["custom-maribel", "Maribel", "Personal", 1200, "NONE"],
  ["custom-seguro-maribel", "Seguro Maribel", "Personalizado", 300, "NONE"],
  ["custom-programadores", "Programadores", "Personal", 1400, "NONE"],
] as const;

export const DEFAULT_FIXED_EXPENSES: FixedExpense[] = recoveredExpenses.map(
  ([id, name, category, monthlyAmount, vatMode]) => ({
    id,
    name,
    category,
    monthlyAmount,
    vatMode,
    vatRate: 21,
    active: true,
    custom: id.startsWith("custom-"),
    validFrom: FIXED_EXPENSES_VALID_FROM,
  }),
);

export function makeFixedExpensesOpenEndedFrom2026(
  expenses: readonly FixedExpense[],
): FixedExpense[] {
  return expenses.map(({ validToExclusive: _validToExclusive, ...expense }) => ({
    ...expense,
    validFrom: FIXED_EXPENSES_VALID_FROM,
  }));
}

export function monthlyAmounts(expense: FixedExpense) {
  const amount = Math.max(0, Number(expense.monthlyAmount) || 0);
  const rate = Math.max(0, Number(expense.vatRate) || 0) / 100;
  if (expense.vatMode === "INCLUDED") {
    const net = amount / (1 + rate);
    return { net, vat: amount - net, gross: amount };
  }
  if (expense.vatMode === "EXCLUDED") {
    const vat = amount * rate;
    return { net: amount, vat, gross: amount + vat };
  }
  return { net: amount, vat: 0, gross: amount };
}

const nextDate = (date: string) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
};

function daysInMonth(date: string) {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function prorateFixedExpenses(
  expenses: readonly FixedExpense[],
  from: string,
  toExclusive: string,
) {
  let net = 0;
  let vat = 0;
  let gross = 0;
  let days = 0;
  for (let date = from; date < toExclusive; date = nextDate(date)) {
    days++;
    const divisor = daysInMonth(date);
    for (const expense of expenses) {
      if (!expense.active) continue;
      if (expense.validFrom && date < expense.validFrom) continue;
      if (expense.validToExclusive && date >= expense.validToExclusive)
        continue;
      const monthly = monthlyAmounts(expense);
      net += monthly.net / divisor;
      vat += monthly.vat / divisor;
      gross += monthly.gross / divisor;
    }
  }
  return { days, net, vat, gross };
}

export function loadFixedExpenses(): FixedExpense[] {
  try {
    const stored = localStorage.getItem(FIXED_EXPENSES_STORAGE_KEY);
    if (!stored) return DEFAULT_FIXED_EXPENSES;
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return DEFAULT_FIXED_EXPENSES;

    if (!localStorage.getItem(OPEN_ENDED_FROM_2026_MIGRATION_KEY)) {
      const migrated = makeFixedExpensesOpenEndedFrom2026(parsed);
      localStorage.setItem(
        OPEN_ENDED_FROM_2026_MIGRATION_KEY,
        "completed",
      );
      localStorage.setItem(FIXED_EXPENSES_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }

    return parsed;
  } catch {
    return DEFAULT_FIXED_EXPENSES;
  }
}

export function saveFixedExpenses(expenses: readonly FixedExpense[]) {
  localStorage.setItem(
    FIXED_EXPENSES_STORAGE_KEY,
    JSON.stringify(expenses),
  );
}

export async function loadSharedFixedExpenses(): Promise<FixedExpense[]> {
  const response = await fetch("/api/fixed-expenses", {
    headers: apiHeaders(),
  });
  const body = (await response.json().catch(() => ({}))) as {
    expenses?: FixedExpense[];
    error?: string;
  };
  if (!response.ok || !Array.isArray(body.expenses))
    throw new Error(body.error || "No se pudieron cargar los gastos fijos");
  return body.expenses;
}

export async function saveSharedFixedExpenses(
  expenses: readonly FixedExpense[],
): Promise<void> {
  const response = await fetch("/api/fixed-expenses", {
    method: "PUT",
    headers: apiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expenses }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "No se pudieron guardar los gastos fijos");
  }
}
