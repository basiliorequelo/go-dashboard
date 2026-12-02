import { describe, expect, it } from "vitest";
import { REAL_MONTHLY_AVERAGE, REAL_EXPENSE_TOTAL, personnelMonthlyCost, prorateMonthlyTotal, selectedExpenseCost } from "./expense-model";
import type { FixedExpense } from "./fixed-expenses";

describe("global expense estimate", () => {
  it("uses only complete January-September months for the reference average", () => {
    expect(REAL_MONTHLY_AVERAGE).toBeCloseTo(7005.983333, 5);
    expect(REAL_EXPENSE_TOTAL).toBeCloseTo(72336.84, 2);
  });

  it("prorates a monthly total by calendar days", () => {
    expect(prorateMonthlyTotal(3100, "2026-10-01", "2026-10-08").net).toBe(700);
  });

  it("adds configured fixed personnel to the real expense reference", () => {
    const personnel = [{
      id: "custom-edelmira", name: "Edelmira", category: "Personal",
      monthlyAmount: 730, vatMode: "NONE", vatRate: 21, active: true,
    }] satisfies FixedExpense[];
    expect(personnelMonthlyCost(personnel)).toBe(730);
    expect(selectedExpenseCost("historical-average", 7000, personnel, "2026-09-01", "2026-10-01").net).toBeCloseTo(7730, 2);
  });
});
