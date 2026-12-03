import fs from "node:fs/promises";
import path from "node:path";
import { RequestError } from "./validation.js";
import {
  hydrateLocalData,
  persistentStoreEnabled,
  remotePutFile,
} from "./persistent-store.js";

const FILE = path.resolve(process.cwd(), "data/fixed-expenses.json");
const QUADRANTS_DIR = path.resolve(process.cwd(), "data/quadrants");
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VAT_MODES = new Set(["NONE", "INCLUDED", "EXCLUDED"]);

type FixedExpense = {
  id: string;
  name: string;
  category: string;
  monthlyAmount: number;
  vatMode: "NONE" | "INCLUDED" | "EXCLUDED";
  vatRate: number;
  active: boolean;
  custom?: boolean;
  validFrom?: string;
  validToExclusive?: string;
};

async function ensureHydrated() {
  if (!persistentStoreEnabled()) return;
  try {
    await hydrateLocalData({
      quadrantsDir: QUADRANTS_DIR,
      fixedExpensesFile: FILE,
      writeFile: (target, content) =>
        fs.writeFile(target, content, { encoding: "utf8", mode: 0o600 }),
      mkdir: (target) =>
        fs.mkdir(target, { recursive: true }).then(() => undefined),
    });
  } catch (error) {
    console.error("[fixed-expenses] hydrate skipped", error);
  }
}

export function validateFixedExpenses(value: unknown): FixedExpense[] {
  const expenses = (value as { expenses?: unknown })?.expenses;
  if (!Array.isArray(expenses) || expenses.length > 100)
    throw new RequestError("La lista de gastos fijos no es válida", 400);
  const ids = new Set<string>();
  for (const [index, item] of expenses.entries()) {
    if (!item || typeof item !== "object")
      throw new RequestError(`Gasto ${index + 1} no válido`, 400);
    const expense = item as Partial<FixedExpense>;
    if (!expense.id?.trim() || ids.has(expense.id))
      throw new RequestError(`Gasto ${index + 1}: identificador no válido`, 400);
    ids.add(expense.id);
    if (!expense.name?.trim() || !expense.category?.trim())
      throw new RequestError(`Gasto ${index + 1}: faltan nombre o categoría`, 400);
    if (typeof expense.monthlyAmount !== "number" || expense.monthlyAmount < 0)
      throw new RequestError(`Gasto ${index + 1}: importe no válido`, 400);
    if (!VAT_MODES.has(expense.vatMode ?? ""))
      throw new RequestError(`Gasto ${index + 1}: tratamiento de IVA no válido`, 400);
    if (typeof expense.vatRate !== "number" || expense.vatRate < 0 || expense.vatRate > 100)
      throw new RequestError(`Gasto ${index + 1}: IVA no válido`, 400);
    if (typeof expense.active !== "boolean")
      throw new RequestError(`Gasto ${index + 1}: estado no válido`, 400);
    if (expense.validFrom && !DATE.test(expense.validFrom))
      throw new RequestError(`Gasto ${index + 1}: fecha inicial no válida`, 400);
    if (expense.validToExclusive && !DATE.test(expense.validToExclusive))
      throw new RequestError(`Gasto ${index + 1}: fecha final no válida`, 400);
  }
  return expenses as FixedExpense[];
}

export async function loadFixedExpenses() {
  await ensureHydrated();
  const expenses = validateFixedExpenses(
    JSON.parse(await fs.readFile(FILE, "utf8")),
  );
  return { expenses };
}

export async function saveFixedExpenses(value: unknown) {
  const expenses = validateFixedExpenses(value);
  const payload = `${JSON.stringify({ expenses }, null, 2)}\n`;
  const temporary = `${FILE}.tmp`;
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(temporary, payload, {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.rename(temporary, FILE);
  try {
    await remotePutFile(
      "backend/data/fixed-expenses.json",
      payload,
      "chore(data): save fixed expenses",
    );
  } catch (error) {
    console.error("[fixed-expenses] remote save failed", error);
  }
  return { saved: true, expenses };
}
