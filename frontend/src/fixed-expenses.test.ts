import { describe, expect, it } from "vitest";
import {
  makeFixedExpensesOpenEndedFrom2026,
  monthlyAmounts,
  prorateFixedExpenses,
  type FixedExpense,
} from "./fixed-expenses";

const expense = (overrides: Partial<FixedExpense> = {}): FixedExpense => ({
  id: "1", name: "Internet", category: "Comunicaciones", monthlyAmount: 121,
  vatMode: "INCLUDED", vatRate: 21, active: true, ...overrides,
});

describe("fixed expenses", () => {
  it("makes every expense valid from 2026 without an expiry date", () => {
    expect(
      makeFixedExpensesOpenEndedFrom2026([
        expense({ validFrom: "2026-04-01", validToExclusive: "2026-05-01" }),
        expense({ id: "expense-2" }),
      ]),
    ).toEqual([
      expense({ validFrom: "2026-01-01" }),
      expense({ id: "expense-2", validFrom: "2026-01-01" }),
    ]);
  });

  it("separates included VAT", () => {
    expect(monthlyAmounts(expense())).toEqual({ net: 100, vat: 21, gross: 121 });
  });

  it("prorates by the real number of calendar days in each month", () => {
    const result = prorateFixedExpenses(
      [expense({ monthlyAmount: 310, vatMode: "NONE" })],
      "2026-10-01", "2026-10-08",
    );
    expect(result.days).toBe(7);
    expect(result.net).toBe(70);
  });

  it("handles ranges crossing months", () => {
    const result = prorateFixedExpenses(
      [expense({ monthlyAmount: 310, vatMode: "NONE" })],
      "2026-10-30", "2026-11-03",
    );
    expect(result.days).toBe(4);
    expect(result.net).toBeCloseTo(20 + 310 / 30 * 2);
  });

  it("respects optional validity dates", () => {
    const result = prorateFixedExpenses(
      [expense({ monthlyAmount: 310, vatMode: "NONE", validFrom: "2026-10-05", validToExclusive: "2026-10-07" })],
      "2026-10-01", "2026-10-10",
    );
    expect(result.net).toBe(20);
  });
});
