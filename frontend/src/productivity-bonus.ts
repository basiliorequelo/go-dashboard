import {
  billableShifts,
  type Quadrant,
  type QuadrantShift,
} from "./quadrants-api";

/**
 * Umbral: solo cuentan los pedidos por encima de 11 en UN turno FOOD.
 * Ej.: 15 pedidos → (15 - 11) × 0,40 = 1,60 €. Con 11 o menos → 0 €.
 */
export const PRODUCTIVITY_BONUS_THRESHOLD = 11;
/** Extra cash fuera de nómina por cada pedido que supera el umbral. */
export const PRODUCTIVITY_BONUS_PER_ORDER = 0.4;
/** Media mensual orientativa (rango habitual ~150–250 €). */
export const DEFAULT_PRODUCTIVITY_BONUS_MONTHLY = 200;

/** Plus fijo mensual prorrateado por días del rango [from, to). */
export function prorateMonthlyProductivityBonus(
  monthlyEUR: number,
  from: string,
  to: string,
) {
  const days = Math.max(
    0,
    Math.round(
      (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) /
        864e5,
    ),
  );
  return Math.max(0, monthlyEUR) * (days / 30);
}

export type RiderOrderEta = {
  riderId: number;
  etaLocal: string; // YYYY-MM-DDTHH:mm:ss (Europe/Madrid wall clock)
};

export type ShiftBonusRow = {
  riderName: string;
  riderId: number | null;
  date: string;
  start: string;
  end: string;
  orders: number;
  bonusEUR: number;
};

export type ProductivityBonusResult = {
  totalBonusEUR: number;
  qualifyingShifts: number;
  qualifyingOrders: number;
  shifts: ShiftBonusRow[];
  unmatchedOrders: number;
};

function shiftStartMs(shift: QuadrantShift) {
  return Date.parse(`${shift.date}T${shift.start}:00Z`);
}

function shiftEndMs(shift: QuadrantShift) {
  return Date.parse(`${shift.endDate}T${shift.end}:00Z`);
}

function etaMs(etaLocal: string) {
  // Treat Madrid wall-clock as the same numeric timeline used by quadrant JSON.
  return Date.parse(`${etaLocal.replace(" ", "T")}Z`);
}

function riderIdsForShift(
  shift: QuadrantShift,
  quadrant: Quadrant,
): Set<number> {
  const ids = new Set<number>();
  if (typeof shift.riderNumber === "number" && Number.isFinite(shift.riderNumber))
    ids.add(shift.riderNumber);
  for (const mapping of quadrant.riderMappings ?? []) {
    if (
      mapping.riderName.trim().toLowerCase() ===
        shift.riderName.trim().toLowerCase() ||
      mapping.sourceName.trim().toLowerCase() ===
        shift.riderName.trim().toLowerCase()
    ) {
      ids.add(mapping.riderId);
    }
  }
  return ids;
}

/**
 * Plus de productividad por turno FOOD del cuadrante.
 * Si un rider tiene mañana y noche, se evalúan por separado.
 * Regla: bonus = max(0, pedidos_en_turno - 11) × 0,40 €.
 */
export function computeProductivityBonus(
  quadrants: readonly Quadrant[],
  orderEtas: readonly RiderOrderEta[],
  from: string,
  to: string,
): ProductivityBonusResult {
  const ordersByRider = new Map<number, number[]>();
  for (const row of orderEtas) {
    if (!row.riderId || !row.etaLocal) continue;
    const day = row.etaLocal.slice(0, 10);
    if (day < from || day >= to) continue;
    const list = ordersByRider.get(row.riderId) ?? [];
    list.push(etaMs(row.etaLocal));
    ordersByRider.set(row.riderId, list);
  }
  for (const list of ordersByRider.values()) list.sort((a, b) => a - b);

  const used = new Set<string>(); // riderId|etaMs assigned to at most one shift
  const shifts: ShiftBonusRow[] = [];
  let unmatchedOrders = 0;

  for (const list of ordersByRider.values()) unmatchedOrders += list.length;

  for (const quadrant of quadrants) {
    if (quadrant.weekEndExclusive <= from || quadrant.weekStart >= to) continue;
    for (const shift of billableShifts(quadrant)) {
      if (shift.activity !== "FOOD") continue;
      if (shift.date < from || shift.date >= to) continue;
      const ids = [...riderIdsForShift(shift, quadrant)];
      if (!ids.length) {
        shifts.push({
          riderName: shift.riderName,
          riderId: null,
          date: shift.date,
          start: shift.start,
          end: shift.end,
          orders: 0,
          bonusEUR: 0,
        });
        continue;
      }
      const start = shiftStartMs(shift);
      const end = shiftEndMs(shift);
      let orders = 0;
      let matchedId: number | null = ids[0] ?? null;
      for (const riderId of ids) {
        const etas = ordersByRider.get(riderId);
        if (!etas) continue;
        matchedId = riderId;
        for (const t of etas) {
          if (t < start || t >= end) continue;
          const key = `${riderId}|${t}`;
          if (used.has(key)) continue;
          used.add(key);
          orders += 1;
          unmatchedOrders -= 1;
        }
      }
      const bonusOrders = Math.max(0, orders - PRODUCTIVITY_BONUS_THRESHOLD);
      const bonusEUR = bonusOrders * PRODUCTIVITY_BONUS_PER_ORDER;
      shifts.push({
        riderName: shift.riderName,
        riderId: matchedId,
        date: shift.date,
        start: shift.start,
        end: shift.end,
        orders,
        bonusEUR,
      });
    }
  }

  const qualifying = shifts.filter((row) => row.bonusEUR > 0);
  return {
    totalBonusEUR: qualifying.reduce((sum, row) => sum + row.bonusEUR, 0),
    qualifyingShifts: qualifying.length,
    qualifyingOrders: qualifying.reduce(
      (sum, row) =>
        sum + Math.max(0, row.orders - PRODUCTIVITY_BONUS_THRESHOLD),
      0,
    ),
    shifts: shifts
      .filter((row) => row.orders > 0 || row.bonusEUR > 0)
      .sort(
        (a, b) =>
          b.bonusEUR - a.bonusEUR ||
          b.orders - a.orders ||
          a.date.localeCompare(b.date),
      ),
    unmatchedOrders: Math.max(0, unmatchedOrders),
  };
}
