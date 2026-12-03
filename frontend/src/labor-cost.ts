import {
  billableShifts,
  shiftHours,
  weekOverlapDays,
  type Quadrant,
} from "./quadrants-api";
import {
  DEFAULT_CONTRACTED_RATE,
  DEFAULT_EXTRA_RATE,
  hasKnownContract,
  isExcludedFromHourlyLabor,
  weeklyContractHours,
} from "./rider-contracts";

export type LaborCostMode = "real" | "flat";

export type RiderLaborBreakdown = {
  rider: string;
  totalHours: number;
  contractedHours: number;
  extraHours: number;
  weeklyContract: number;
  knownContract: boolean;
  contractedCost: number;
  extraCost: number;
  totalCost: number;
};

export type LaborCostResult = {
  totalHours: number;
  contractedHours: number;
  extraHours: number;
  contractedCost: number;
  extraCost: number;
  totalCost: number;
  blendedRate: number;
  riders: RiderLaborBreakdown[];
  missingContracts: string[];
};

export type LaborCostOptions = {
  mode?: LaborCostMode;
  flatRate?: number;
  contractedRate?: number;
  extraRate?: number;
  /** Por defecto todas las actividades (FOOD, AMAZON, CALL_CENTER). */
  activities?: string[] | "ALL";
};

function normalizeName(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function activityAllowed(activity: string, filter: string[] | "ALL" | undefined) {
  if (!filter || filter === "ALL") return true;
  const key = activity.trim().toUpperCase();
  return filter.some((a) => a.trim().toUpperCase() === key);
}

/** Horas por rider en un cuadrante dentro de [from, to). */
function hoursByRiderInWeek(
  quadrant: Quadrant,
  from: string,
  to: string,
  activities: string[] | "ALL",
): Map<string, { name: string; hours: number }> {
  const map = new Map<string, { name: string; hours: number }>();
  for (const shift of billableShifts(quadrant)) {
    if (!activityAllowed(shift.activity, activities)) continue;
    if (shift.date < from || shift.date >= to) continue;
    if (isExcludedFromHourlyLabor(shift.riderName)) continue;
    const key = normalizeName(shift.riderName);
    if (!key) continue;
    const hours = shiftHours(shift);
    const prev = map.get(key);
    if (prev) prev.hours += hours;
    else map.set(key, { name: shift.riderName.trim(), hours });
  }
  return map;
}

function emptyResult(): LaborCostResult {
  return {
    totalHours: 0,
    contractedHours: 0,
    extraHours: 0,
    contractedCost: 0,
    extraCost: 0,
    totalCost: 0,
    blendedRate: 0,
    riders: [],
    missingContracts: [],
  };
}

/**
 * Coste laboral del período.
 * Modo real: min(horas, contrato×días/7) × tarifa con SS + extras × cash.
 * Modo plano: todas las horas × flatRate (Coste/h).
 * Todas las actividades cuentan igual.
 */
export function computeLaborCost(
  quadrants: readonly Quadrant[],
  from: string,
  to: string,
  options: LaborCostOptions = {},
): LaborCostResult {
  const mode = options.mode ?? "real";
  const contractedRate = options.contractedRate ?? DEFAULT_CONTRACTED_RATE;
  const extraRate = options.extraRate ?? DEFAULT_EXTRA_RATE;
  const activities = options.activities ?? "ALL";
  const flatRateFallback =
    options.flatRate ??
    quadrants.find((q) => q.hourlyCost > 0)?.hourlyCost ??
    9;

  const aggregate = new Map<
    string,
    {
      name: string;
      totalHours: number;
      contractedHours: number;
      extraHours: number;
      weeklyContract: number;
      knownContract: boolean;
      contractedCost: number;
      extraCost: number;
      totalCost: number;
    }
  >();

  for (const quadrant of quadrants) {
    const days = weekOverlapDays(
      quadrant.weekStart,
      quadrant.weekEndExclusive,
      from,
      to,
    );
    if (!days) continue;

    const rateForFlat = options.flatRate ?? quadrant.hourlyCost ?? flatRateFallback;

    if (quadrant.weeklyHoursEstimated && (quadrant.weeklyHours ?? 0) > 0) {
      const hours = (quadrant.weeklyHours! * days) / 7;
      const key = `__estimated__${quadrant.weekStart}`;
      const cost =
        mode === "flat"
          ? hours * rateForFlat
          : hours * contractedRate; // sin desglose rider → asume tarifa con SS
      const prev = aggregate.get(key) ?? {
        name: `Estimación S${quadrant.week}`,
        totalHours: 0,
        contractedHours: 0,
        extraHours: 0,
        weeklyContract: 0,
        knownContract: false,
        contractedCost: 0,
        extraCost: 0,
        totalCost: 0,
      };
      prev.totalHours += hours;
      if (mode === "flat") {
        prev.extraHours += hours;
        prev.extraCost += cost;
      } else {
        prev.contractedHours += hours;
        prev.contractedCost += cost;
      }
      prev.totalCost += cost;
      aggregate.set(key, prev);
      continue;
    }

    const byRider = hoursByRiderInWeek(quadrant, from, to, activities);
    for (const { name, hours } of byRider.values()) {
      const key = normalizeName(name);
      const weekly = weeklyContractHours(name);
      const known = hasKnownContract(name);
      const contractForRange = weekly * (days / 7);

      let cHours: number;
      let eHours: number;
      let cCost: number;
      let eCost: number;
      let cost: number;

      if (mode === "flat") {
        cHours = 0;
        eHours = hours;
        cCost = 0;
        eCost = hours * rateForFlat;
        cost = eCost;
      } else {
        cHours = Math.min(hours, contractForRange);
        eHours = Math.max(0, hours - contractForRange);
        cCost = cHours * contractedRate;
        eCost = eHours * extraRate;
        cost = cCost + eCost;
      }

      const prev = aggregate.get(key) ?? {
        name,
        totalHours: 0,
        contractedHours: 0,
        extraHours: 0,
        weeklyContract: weekly,
        knownContract: known,
        contractedCost: 0,
        extraCost: 0,
        totalCost: 0,
      };
      prev.totalHours += hours;
      prev.contractedHours += cHours;
      prev.extraHours += eHours;
      prev.contractedCost += cCost;
      prev.extraCost += eCost;
      prev.totalCost += cost;
      prev.weeklyContract = Math.max(prev.weeklyContract, weekly);
      prev.knownContract = prev.knownContract || known;
      aggregate.set(key, prev);
    }
  }

  if (!aggregate.size) return emptyResult();

  const riders: RiderLaborBreakdown[] = [...aggregate.values()]
    .map((row) => ({
      rider: row.name,
      totalHours: row.totalHours,
      contractedHours: row.contractedHours,
      extraHours: row.extraHours,
      weeklyContract: row.weeklyContract,
      knownContract: row.knownContract,
      contractedCost: row.contractedCost,
      extraCost: row.extraCost,
      totalCost: row.totalCost,
    }))
    .sort((a, b) => b.totalCost - a.totalCost || a.rider.localeCompare(b.rider));

  const totalHours = riders.reduce((s, r) => s + r.totalHours, 0);
  const contractedHours = riders.reduce((s, r) => s + r.contractedHours, 0);
  const extraHours = riders.reduce((s, r) => s + r.extraHours, 0);
  const contractedCost = riders.reduce((s, r) => s + r.contractedCost, 0);
  const extraCost = riders.reduce((s, r) => s + r.extraCost, 0);
  const totalCost = riders.reduce((s, r) => s + r.totalCost, 0);

  return {
    totalHours,
    contractedHours,
    extraHours,
    contractedCost,
    extraCost,
    totalCost,
    blendedRate: totalHours > 0 ? totalCost / totalHours : 0,
    riders,
    missingContracts: riders
      .filter((r) => !r.knownContract && !r.rider.startsWith("Estimación"))
      .map((r) => r.rider)
      .sort((a, b) => a.localeCompare(b)),
  };
}

/** Tarifa efectiva por semana ISO (weekStart) para imputar slots. */
export function blendedRateByWeek(
  quadrants: readonly Quadrant[],
  from: string,
  to: string,
  options: LaborCostOptions = {},
): Map<string, number> {
  const map = new Map<string, number>();
  for (const quadrant of quadrants) {
    const days = weekOverlapDays(
      quadrant.weekStart,
      quadrant.weekEndExclusive,
      from,
      to,
    );
    if (!days) continue;
    const weekFrom =
      quadrant.weekStart > from ? quadrant.weekStart : from;
    const weekTo =
      quadrant.weekEndExclusive < to ? quadrant.weekEndExclusive : to;
    const labor = computeLaborCost([quadrant], weekFrom, weekTo, options);
    const flatFallback =
      options.flatRate ?? quadrant.hourlyCost ?? DEFAULT_EXTRA_RATE;
    map.set(
      quadrant.weekStart,
      labor.blendedRate > 0 ? labor.blendedRate : flatFallback,
    );
  }
  return map;
}
