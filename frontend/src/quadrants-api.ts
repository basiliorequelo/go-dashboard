import { useCallback, useEffect, useState } from "react";
import { apiHeaders } from "./auth";

export type Activity = "FOOD" | "AMAZON" | "CALL_CENTER";
export type QuadrantShift = {
  riderName: string;
  date: string;
  start: string;
  endDate: string;
  end: string;
  activity: Activity;
  riderNumber?: number | null;
};
export type NonServiceDay = {
  date: string;
  reason: string;
};

export type QuadrantWarning =
  | string
  | {
      type?: string;
      rider?: string | null;
      riderNumber?: number | null;
      date?: string;
      reason?: string;
      alternatives?: string[];
      [key: string]: unknown;
    };

export type Quadrant = {
  schemaVersion: 1;
  week: number;
  year: number;
  weekStart: string;
  weekEndExclusive: string;
  timezone: "Europe/Madrid";
  source: string;
  hourlyCost: number;
  riderMappings?: { riderId: number; riderName: string; sourceName: string }[];
  shifts: QuadrantShift[];
  /** Días sin servicio operativo: se mantienen en el cuadrante pero no cuentan a coste/horas. */
  nonServiceDays?: NonServiceDay[];
  fixedMonthlyStaff: { name: string; grossMonthlyCost: number }[];
  warnings: QuadrantWarning[];
  weeklyHours?: number;
  weeklyHourlyCostEUR?: number;
  weeklyHoursEstimated?: boolean;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: apiHeaders({
      "Content-Type": "application/json",
      ...init?.headers,
    }),
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok)
    throw new Error(body.error || `Error HTTP ${response.status}`);
  return body as T;
}

export function useQuadrants() {
  const [quadrants, setQuadrants] = useState<Quadrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request<{ rows: Quadrant[] }>(
        "/api/quadrants?include=full",
      );
      setQuadrants(result.rows);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudieron cargar",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);
  return { quadrants, loading, error, refresh };
}

export async function saveQuadrant(quadrant: Quadrant) {
  return request(`/api/quadrants/${quadrant.year}/${quadrant.week}`, {
    method: "PUT",
    body: JSON.stringify(quadrant),
  });
}

export async function removeQuadrant(year: number, week: number) {
  return request(`/api/quadrants/${year}/${week}`, { method: "DELETE" });
}

export function shiftHours(shift: QuadrantShift) {
  const start = Date.parse(`${shift.date}T${shift.start}:00Z`);
  const end = Date.parse(`${shift.endDate}T${shift.end}:00Z`);
  return (end - start) / 3600e3;
}

export function nonServiceDates(quadrant: Pick<Quadrant, "nonServiceDays">) {
  return new Set((quadrant.nonServiceDays ?? []).map((day) => day.date));
}

/** Turnos que computan a horas/coste (excluye días sin servicio). */
export function billableShifts(quadrant: Quadrant) {
  const excluded = nonServiceDates(quadrant);
  if (!excluded.size) return quadrant.shifts;
  return quadrant.shifts.filter((shift) => !excluded.has(shift.date));
}

/** Días de solape entre la semana ISO y un rango [from, to). */
export function weekOverlapDays(
  weekStart: string,
  weekEndExclusive: string,
  from: string,
  to: string,
) {
  const start = weekStart > from ? weekStart : from;
  const end = weekEndExclusive < to ? weekEndExclusive : to;
  if (end <= start) return 0;
  return (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
    864e5;
}

/**
 * Horas FOOD billables en [from, to).
 * Semanas estimadas (sin turnos) usan weeklyHours prorrateado.
 */
export function foodHoursInRange(
  quadrants: readonly Quadrant[],
  from: string,
  to: string,
) {
  let hours = 0;
  for (const quadrant of quadrants) {
    if (quadrant.weeklyHoursEstimated && (quadrant.weeklyHours ?? 0) > 0) {
      hours +=
        (quadrant.weeklyHours! *
          weekOverlapDays(
            quadrant.weekStart,
            quadrant.weekEndExclusive,
            from,
            to,
          )) /
        7;
      continue;
    }
    for (const shift of billableShifts(quadrant)) {
      if (shift.activity !== "FOOD") continue;
      if (shift.date < from || shift.date >= to) continue;
      hours += shiftHours(shift);
    }
  }
  return hours;
}

export function formatQuadrantWarning(warning: QuadrantWarning) {
  if (typeof warning === "string") return warning;
  const parts = [
    warning.rider,
    warning.date,
    warning.reason ?? warning.type,
  ].filter(Boolean);
  return parts.join(" · ") || JSON.stringify(warning);
}
