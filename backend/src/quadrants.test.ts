import assert from "node:assert/strict";
import test from "node:test";
import { quadrantSummary, validateQuadrant } from "./quadrants.js";

const valid = {
  schemaVersion: 1,
  week: 38,
  year: 2026,
  weekStart: "2026-09-14",
  weekEndExclusive: "2026-09-21",
  timezone: "Europe/Madrid",
  source: "semana-38.pdf",
  hourlyCost: 11,
  shifts: [
    {
      riderName: "PACO",
      date: "2026-09-14",
      start: "20:00",
      endDate: "2026-09-15",
      end: "00:30",
      activity: "FOOD",
    },
  ],
  fixedMonthlyStaff: [],
  warnings: [],
};

test("valida turnos y calcula horas aunque crucen medianoche", () => {
  const quadrant = validateQuadrant(valid);
  assert.equal(quadrantSummary(quadrant).hours.FOOD, 4.5);
});

test("rechaza turnos fuera del intervalo semanal", () => {
  assert.throws(() =>
    validateQuadrant({
      ...valid,
      shifts: [{ ...valid.shifts[0], date: "2026-09-21" }],
    }),
  );
});

test("acepta semana estimada con weeklyHours y sin turnos", () => {
  const quadrant = validateQuadrant({
    ...valid,
    source: null as unknown as string,
    shifts: [],
    weeklyHours: 351.25,
    weeklyHoursEstimated: true,
    weeklyHourlyCostEUR: 3863.75,
    warnings: [
      {
        type: "ESTIMATED_WEEK",
        reason: "Mediana anual",
      },
    ],
  });
  assert.equal(quadrant.source, "ESTIMATED_MEDIAN");
  assert.equal(quadrantSummary(quadrant).hours.FOOD, 351.25);
  assert.equal(quadrantSummary(quadrant).weeklyHoursEstimated, true);
});

test("rechaza semana estimada con turnos inventados", () => {
  assert.throws(() =>
    validateQuadrant({
      ...valid,
      weeklyHours: 351.25,
      weeklyHoursEstimated: true,
    }),
  );
});
