import { describe, expect, it } from "vitest";
import { allocateRiderCostBySlot } from "./cost-allocation";

describe("rider cost allocation by operational slot", () => {
  it("excludes non-service days from scheduled cost", () => {
    const result = allocateRiderCostBySlot(
      [
        {
          schemaVersion: 1,
          week: 46,
          year: 2026,
          weekStart: "2026-11-09",
          weekEndExclusive: "2026-11-16",
          timezone: "Europe/Madrid",
          source: "test",
          hourlyCost: 10,
          riderMappings: [],
          fixedMonthlyStaff: [],
          warnings: [],
          nonServiceDays: [
            {
              date: "2026-11-11",
              reason: "Inclemencias meteorológicas — sin servicio",
            },
          ],
          shifts: [
            {
              riderName: "A",
              date: "2026-11-11",
              start: "20:00",
              endDate: "2026-11-11",
              end: "23:00",
              activity: "FOOD",
            },
            {
              riderName: "A",
              date: "2026-11-12",
              start: "20:00",
              endDate: "2026-11-12",
              end: "23:00",
              activity: "FOOD",
            },
          ],
        },
      ],
      [],
      "2026-11-09",
      "2026-11-16",
    );
    expect(result.scheduledCost).toBe(30);
    expect(result.idleCost).toBe(30);
  });

  it("cuenta semanas estimadas como coste programado idle", () => {
    const result = allocateRiderCostBySlot(
      [
        {
          schemaVersion: 1,
          week: 1,
          year: 2025,
          weekStart: "2024-12-30",
          weekEndExclusive: "2025-01-06",
          timezone: "Europe/Madrid",
          source: "ESTIMATED_MEDIAN",
          hourlyCost: 11,
          riderMappings: [],
          fixedMonthlyStaff: [],
          warnings: [],
          shifts: [],
          weeklyHours: 351.25,
          weeklyHoursEstimated: true,
        },
      ],
      [],
      "2024-12-30",
      "2025-01-06",
    );
    expect(result.scheduledCost).toBeCloseTo(3863.75);
    expect(result.idleCost).toBeCloseTo(3863.75);
    expect(result.allocatedCost).toBe(0);
  });

  it("splits each slot by GO_RIDERS demand and preserves idle cost", () => {
    const result = allocateRiderCostBySlot(
      [
        {
          schemaVersion: 1,
          week: 43,
          year: 2026,
          weekStart: "2026-10-19",
          weekEndExclusive: "2026-10-26",
          timezone: "Europe/Madrid",
          source: "test",
          hourlyCost: 10,
          riderMappings: [],
          fixedMonthlyStaff: [],
          warnings: [],
          shifts: [
            { riderName: "A", date: "2026-10-19", start: "20:30", endDate: "2026-10-19", end: "22:00", activity: "FOOD" },
          ],
        },
      ],
      [
        { date: "2026-10-19", hour: 20, storeId: 1, orders: 1 },
        { date: "2026-10-19", hour: 20, storeId: 2, orders: 1 },
      ],
      "2026-10-19",
      "2026-10-26",
    );
    expect(result.byWeekAndStore.get("2026-10-19|1")?.cost).toBe(2.5);
    expect(result.byWeekAndStore.get("2026-10-19|2")?.riderHours).toBe(0.25);
    expect(result.allocatedCost).toBe(5);
    expect(result.idleCost).toBe(10);
    expect(result.scheduledCost).toBe(15);
    expect(result.byWeek.get("2026-10-19")).toEqual({
      scheduledCost: 15,
      allocatedCost: 5,
      idleCost: 10,
    });
  });

  it("suma el plus de productividad (nonFoodIdle) al coste programado", () => {
    const result = allocateRiderCostBySlot(
      [
        {
          schemaVersion: 1,
          week: 48,
          year: 2026,
          weekStart: "2026-11-23",
          weekEndExclusive: "2026-11-30",
          timezone: "Europe/Madrid",
          source: "test",
          hourlyCost: 10,
          riderMappings: [],
          fixedMonthlyStaff: [],
          warnings: [],
          shifts: [
            {
              riderName: "A",
              date: "2026-11-24",
              start: "20:00",
              endDate: "2026-11-24",
              end: "21:00",
              activity: "FOOD",
            },
          ],
        },
      ],
      [],
      "2026-11-23",
      "2026-11-30",
      {
        nonFoodIdleByWeek: new Map([["2026-11-23", 1.6]]), // 4 × 0,40 €
      },
    );
    expect(result.scheduledCost).toBeCloseTo(10 + 1.6, 5);
    expect(result.idleCost).toBeCloseTo(10 + 1.6, 5);
    expect(result.byWeek.get("2026-11-23")?.scheduledCost).toBeCloseTo(11.6, 5);
  });
});
