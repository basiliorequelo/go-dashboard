import type { StoreHourRow } from "./api";
import {
  billableShifts,
  weekOverlapDays,
  type Quadrant,
} from "./quadrants-api";

export type StoreCostAllocation = {
  cost: number;
  riderHours: number;
  orders: number;
};

export type CostAllocationResult = {
  byWeekAndStore: ReadonlyMap<string, StoreCostAllocation>;
  byWeek: ReadonlyMap<
    string,
    { scheduledCost: number; allocatedCost: number; idleCost: number }
  >;
  scheduledCost: number;
  allocatedCost: number;
  idleCost: number;
};

export type AllocateRiderCostOptions = {
  /** Tarifa €/h por weekStart; por defecto quadrant.hourlyCost. */
  rateForWeek?: (weekStart: string, quadrant: Quadrant) => number;
  /**
   * Coste de horas no-FOOD (u otros) a sumar como idle por semana,
   * para que el programado se acerque al coste laboral total.
   */
  nonFoodIdleByWeek?: ReadonlyMap<string, number>;
};

const instant = (date: string, time: string) =>
  Date.parse(`${date}T${time}:00Z`);

function mondayOf(date: string) {
  const value = new Date(`${date}T12:00:00Z`);
  const offset = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - offset);
  return value.toISOString().slice(0, 10);
}

/** Allocate the real scheduled FOOD capacity of every local clock-hour. */
export function allocateRiderCostBySlot(
  quadrants: readonly Quadrant[],
  rows: readonly StoreHourRow[],
  from: string,
  to: string,
  options: AllocateRiderCostOptions = {},
): CostAllocationResult {
  const rangeStart = instant(from, "00:00");
  const rangeEnd = instant(to, "00:00");
  const slotCost = new Map<string, { cost: number; hours: number }>();

  const estimatedByWeek = new Map<string, number>();

  for (const quadrant of quadrants) {
    const rate =
      options.rateForWeek?.(quadrant.weekStart, quadrant) ??
      quadrant.hourlyCost;

    if (quadrant.weeklyHoursEstimated && (quadrant.weeklyHours ?? 0) > 0) {
      const days = weekOverlapDays(
        quadrant.weekStart,
        quadrant.weekEndExclusive,
        from,
        to,
      );
      if (!days) continue;
      const cost = ((quadrant.weeklyHours! * days) / 7) * rate;
      estimatedByWeek.set(
        quadrant.weekStart,
        (estimatedByWeek.get(quadrant.weekStart) ?? 0) + cost,
      );
      continue;
    }
    for (const shift of billableShifts(quadrant)) {
      if (shift.activity !== "FOOD") continue;
      const start = Math.max(rangeStart, instant(shift.date, shift.start));
      const end = Math.min(rangeEnd, instant(shift.endDate, shift.end));
      if (end <= start) continue;
      let cursor = Math.floor(start / 3_600_000) * 3_600_000;
      while (cursor < end) {
        const overlap = Math.max(
          0,
          Math.min(end, cursor + 3_600_000) - Math.max(start, cursor),
        );
        if (overlap) {
          const date = new Date(cursor).toISOString().slice(0, 10);
          const hour = new Date(cursor).getUTCHours();
          const key = `${date}|${hour}`;
          const hours = overlap / 3_600_000;
          const current = slotCost.get(key) ?? { cost: 0, hours: 0 };
          current.hours += hours;
          current.cost += hours * rate;
          slotCost.set(key, current);
        }
        cursor += 3_600_000;
      }
    }
  }

  const demandBySlot = new Map<string, StoreHourRow[]>();
  for (const row of rows) {
    const key = `${row.date}|${row.hour}`;
    const slotRows = demandBySlot.get(key) ?? [];
    slotRows.push(row);
    demandBySlot.set(key, slotRows);
  }

  const allocations = new Map<string, StoreCostAllocation>();
  const byWeek = new Map<
    string,
    { scheduledCost: number; allocatedCost: number; idleCost: number }
  >();
  let allocatedCost = 0;
  let idleCost = 0;
  for (const [slot, capacity] of slotCost) {
    const week = mondayOf(slot.slice(0, 10));
    const weekCost = byWeek.get(week) ?? {
      scheduledCost: 0,
      allocatedCost: 0,
      idleCost: 0,
    };
    weekCost.scheduledCost += capacity.cost;
    const demand = demandBySlot.get(slot) ?? [];
    const totalOrders = demand.reduce((total, row) => total + row.orders, 0);
    if (!totalOrders) {
      idleCost += capacity.cost;
      weekCost.idleCost += capacity.cost;
      byWeek.set(week, weekCost);
      continue;
    }
    for (const row of demand) {
      const share = row.orders / totalOrders;
      const key = `${mondayOf(row.date)}|${row.storeId}`;
      const current = allocations.get(key) ?? {
        cost: 0,
        riderHours: 0,
        orders: 0,
      };
      current.cost += capacity.cost * share;
      current.riderHours += capacity.hours * share;
      current.orders += row.orders;
      allocations.set(key, current);
      allocatedCost += capacity.cost * share;
      weekCost.allocatedCost += capacity.cost * share;
    }
    byWeek.set(week, weekCost);
  }

  // Semanas estimadas: sin turnos → coste variable agregado como idle (sin tienda).
  for (const [week, cost] of estimatedByWeek) {
    const weekCost = byWeek.get(week) ?? {
      scheduledCost: 0,
      allocatedCost: 0,
      idleCost: 0,
    };
    weekCost.scheduledCost += cost;
    weekCost.idleCost += cost;
    byWeek.set(week, weekCost);
    idleCost += cost;
  }

  // Horas no-FOOD (Amazon/call, etc.): coste laboral residual como idle.
  if (options.nonFoodIdleByWeek) {
    for (const [week, cost] of options.nonFoodIdleByWeek) {
      if (!cost) continue;
      const weekCost = byWeek.get(week) ?? {
        scheduledCost: 0,
        allocatedCost: 0,
        idleCost: 0,
      };
      weekCost.scheduledCost += cost;
      weekCost.idleCost += cost;
      byWeek.set(week, weekCost);
      idleCost += cost;
    }
  }

  return {
    byWeekAndStore: allocations,
    byWeek,
    scheduledCost: allocatedCost + idleCost,
    allocatedCost,
    idleCost,
  };
}
