import { describe, expect, it } from "vitest";
import { computeLaborCost } from "./labor-cost";
import type { Quadrant } from "./quadrants-api";

function sampleWeek(overrides: Partial<Quadrant> = {}): Quadrant {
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
        riderName: "Miguel Antonio Cava Gonzalez",
        date: "2026-11-24",
        start: "13:00",
        endDate: "2026-11-24",
        end: "21:00",
        activity: "FOOD",
      },
      {
        riderName: "Miguel Antonio Cava Gonzalez",
        date: "2026-11-25",
        start: "13:00",
        endDate: "2026-11-25",
        end: "17:00",
        activity: "AMAZON",
      },
      {
        riderName: "Adrian Meliton Rodriguez",
        date: "2026-11-24",
        start: "18:00",
        endDate: "2026-11-24",
        end: "22:00",
        activity: "FOOD",
      },
    ],
    fixedMonthlyStaff: [],
    warnings: [],
    ...overrides,
  };
}

describe("computeLaborCost", () => {
  it("trata FOOD y Amazon igual en modo real (contrato + extras)", () => {
    const labor = computeLaborCost(
      [sampleWeek()],
      "2026-11-23",
      "2026-11-30",
      { mode: "real", contractedRate: 9.91, extraRate: 7.5 },
    );
    // Miguel: 8 FOOD + 4 Amazon = 12 h; contrato 6 (vida laboral) → 6×9.91 + 6×7.5
    const miguel = labor.riders.find((r) =>
      r.rider.toLowerCase().includes("miguel"),
    )!;
    expect(miguel.totalHours).toBe(12);
    expect(miguel.contractedHours).toBe(6);
    expect(miguel.extraHours).toBe(6);
    expect(miguel.totalCost).toBeCloseTo(6 * 9.91 + 6 * 7.5, 2);

    // Adrián: 4 h; contrato 2 → 2×9.91 + 2×7.5
    const adrian = labor.riders.find((r) =>
      r.rider.toLowerCase().includes("adrian"),
    )!;
    expect(adrian.contractedHours).toBe(2);
    expect(adrian.extraHours).toBe(2);
    expect(adrian.totalCost).toBeCloseTo(2 * 9.91 + 2 * 7.5, 2);
  });

  it("modo plano aplica Coste/h a todas las horas", () => {
    const labor = computeLaborCost(
      [sampleWeek()],
      "2026-11-23",
      "2026-11-30",
      { mode: "flat", flatRate: 11 },
    );
    expect(labor.totalHours).toBe(16);
    expect(labor.totalCost).toBeCloseTo(16 * 11, 2);
    expect(labor.contractedHours).toBe(0);
  });

  it("excluye call de Edelmira, María José y Maribel del coste horario", () => {
    const week = sampleWeek({
      shifts: [
        ...sampleWeek().shifts,
        {
          riderName: "Edelmira",
          date: "2026-11-24",
          start: "09:00",
          endDate: "2026-11-24",
          end: "17:00",
          activity: "CALL_CENTER",
        },
        {
          riderName: "María José",
          date: "2026-11-24",
          start: "09:00",
          endDate: "2026-11-24",
          end: "15:00",
          activity: "CALL_CENTER",
        },
        {
          riderName: "Maribel",
          date: "2026-11-25",
          start: "10:00",
          endDate: "2026-11-25",
          end: "14:00",
          activity: "CALL_CENTER",
        },
        {
          riderName: "Maria Isabel Mejias Jimenez",
          date: "2026-11-25",
          start: "15:00",
          endDate: "2026-11-25",
          end: "18:00",
          activity: "CALL_CENTER",
        },
      ],
    });
    const labor = computeLaborCost([week], "2026-11-23", "2026-11-30", {
      mode: "flat",
      flatRate: 11,
    });
    expect(labor.totalHours).toBe(16);
    expect(
      labor.riders.some((r) => /edelmira|maria jose|maribel/i.test(r.rider)),
    ).toBe(false);
  });
});
