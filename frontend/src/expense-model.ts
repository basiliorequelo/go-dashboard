import { prorateFixedExpenses, type FixedExpense } from "./fixed-expenses";

export type ExpenseMode = "historical-average" | "configured-grid";

export const REAL_EXPENSE_MONTHS = [
  { month: "Enero", amount: 6833.84, complete: true },
  { month: "Febrero", amount: 4568.27, complete: true },
  { month: "Marzo", amount: 5764.28, complete: true },
  { month: "Abril", amount: 11189.04, complete: true },
  { month: "Mayo", amount: 8166.53, complete: true },
  { month: "Junio", amount: 6294.15, complete: true },
  { month: "Julio", amount: 11868.8, complete: true },
  { month: "Agosto", amount: 3514.43, complete: true },
  { month: "Septiembre", amount: 4854.51, complete: true },
  { month: "Octubre (hasta el 27)", amount: 9282.99, complete: false },
] as const;

export const REAL_EXPENSE_TOTAL = REAL_EXPENSE_MONTHS.reduce(
  (total, row) => total + row.amount,
  0,
);

const completeMonths = REAL_EXPENSE_MONTHS.filter((row) => row.complete);
export const REAL_MONTHLY_AVERAGE = completeMonths.reduce(
  (total, row) => total + row.amount,
  0,
) / completeMonths.length;

const PERSONNEL_EXPENSE_IDS = new Set([
  "custom-edelmira",
  "custom-maria-jose",
  "custom-maribel",
  "custom-seguro-maribel",
  "custom-programadores",
]);

/** Call center en fijos: única fuente (activar/importe en la rejilla). Sin hardcode 1.500. */
const CALL_CENTER_FIXED_IDS = new Set([
  "custom-edelmira",
  "custom-maria-jose",
  "custom-maribel",
]);

function activeExpenseNetMonthly(expense: FixedExpense) {
  const amount = Math.max(0, Number(expense.monthlyAmount) || 0);
  const rate = Math.max(0, Number(expense.vatRate) || 0) / 100;
  return expense.vatMode === "INCLUDED" ? amount / (1 + rate) : amount;
}

export function personnelMonthlyCost(expenses: readonly FixedExpense[]) {
  return expenses
    .filter((expense) => expense.active && PERSONNEL_EXPENSE_IDS.has(expense.id))
    .reduce((total, expense) => total + activeExpenseNetMonthly(expense), 0);
}

export function callCenterFixedMonthly(expenses: readonly FixedExpense[]) {
  const active = expenses.filter(
    (expense) => expense.active && CALL_CENTER_FIXED_IDS.has(expense.id),
  );
  return {
    monthly: active.reduce(
      (total, expense) => total + activeExpenseNetMonthly(expense),
      0,
    ),
    names: active.map((expense) => expense.name),
    count: active.length,
  };
}

const nextDate = (date: string) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
};

const daysInMonth = (date: string) => {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
};

export function prorateMonthlyTotal(monthlyAmount: number, from: string, toExclusive: string) {
  let amount = 0;
  let days = 0;
  for (let date = from; date < toExclusive; date = nextDate(date)) {
    days++;
    amount += Math.max(0, Number(monthlyAmount) || 0) / daysInMonth(date);
  }
  return { days, net: amount, vat: 0, gross: amount };
}

export function selectedExpenseCost(
  mode: ExpenseMode,
  monthlyEstimate: number,
  expenses: readonly FixedExpense[],
  from: string,
  toExclusive: string,
) {
  return mode === "historical-average"
    ? prorateMonthlyTotal(
        monthlyEstimate + personnelMonthlyCost(expenses),
        from,
        toExclusive,
      )
    : prorateFixedExpenses(expenses, from, toExclusive);
}
