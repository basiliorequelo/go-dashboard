import { describe, expect, it } from "vitest";
import {
  computeProductivityBonus,
  DEFAULT_PRODUCTIVITY_BONUS_MONTHLY,
  prorateMonthlyProductivityBonus,
} from "./productivity-bonus";
import type { Quadrant } from "./quadrants-api";

function week(): Quadrant {
  return {
    schemaVersion: 1,
    week: 48,
    year: 2026,
    weekStart: "2026-11-23",
    weekEndExclusive: "2026-11-30",
    timezone: "Europe/Madrid",
    source: "test",
    hourlyCost: 9,
    shifts: [
      {
        riderName: "Miguel Atienza",
        riderNumber: 1,
        date: "2026-11-24",
        start: "13:00",
        endDate: "2026-11-24",
        end: "16:00",
        activity: "FOOD",
      },
      {
        riderName: "Miguel Atienza",
        riderNumber: 1,
        date: "2026-11-24",
        start: "20:00",
        endDate: "2026-11-24",
        end: "23:00",
        activity: "FOOD",
      },
    ],
    fixedMonthlyStaff: [],
    warnings: [],
  };
}

function etas(riderId: number, date: string, hour: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    riderId,
    etaLocal: `${date}T${String(hour).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00`,
  }));
}

describe("computeProductivityBonus", () => {
  it("con 11 pedidos exactos no hay plus", () => {
    const morning = etas(1, "2026-11-24", 14, 11);
    const result = computeProductivityBonus(
      [week()],
      morning,
      "2026-11-23",
      "2026-11-30",
    );
    expect(result.qualifyingShifts).toBe(0);
    expect(result.totalBonusEUR).toBe(0);
  });

  it("no mezcla mañana y noche del mismo día", () => {
    const morning = etas(1, "2026-11-24", 14, 10); // no llega
    const night = etas(1, "2026-11-24", 21, 12); // 12-11=1
    const result = computeProductivityBonus(
      [week()],
      [...morning, ...night],
      "2026-11-23",
      "2026-11-30",
    );
    expect(result.qualifyingShifts).toBe(1);
    expect(result.totalBonusEUR).toBeCloseTo(1 * 0.4, 5);
    const morningRow = result.shifts.find((s) => s.start === "13:00");
    const nightRow = result.shifts.find((s) => s.start === "20:00");
    expect(morningRow?.orders).toBe(10);
    expect(morningRow?.bonusEUR).toBe(0);
    expect(nightRow?.orders).toBe(12);
    expect(nightRow?.bonusEUR).toBeCloseTo(0.4, 5);
  });

  it("15 pedidos → 4 × 0,40 = 1,60 €", () => {
    const result = computeProductivityBonus(
      [week()],
      etas(1, "2026-11-24", 21, 15),
      "2026-11-23",
      "2026-11-30",
    );
    expect(result.totalBonusEUR).toBeCloseTo(4 * 0.4, 5);
  });

  it("20 pedidos → 9 × 0,40 = 3,60 €", () => {
    const result = computeProductivityBonus(
      [week()],
      etas(1, "2026-11-24", 21, 20),
      "2026-11-23",
      "2026-11-30",
    );
    expect(result.totalBonusEUR).toBeCloseTo(9 * 0.4, 5);
  });
});

describe("prorateMonthlyProductivityBonus", () => {
  it("prorratea la media mensual por días del rango", () => {
    expect(
      prorateMonthlyProductivityBonus(
        DEFAULT_PRODUCTIVITY_BONUS_MONTHLY,
        "2026-11-01",
        "2026-12-01",
      ),
    ).toBeCloseTo(200, 5);
    expect(
      prorateMonthlyProductivityBonus(200, "2026-11-01", "2026-11-16"),
    ).toBeCloseTo(100, 5);
  });
});
