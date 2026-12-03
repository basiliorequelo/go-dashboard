import fs from "node:fs/promises";
import path from "node:path";
import { RequestError } from "./validation.js";
import {
  hydrateLocalData,
  persistentStoreEnabled,
  remoteDeleteFile,
  remotePutFile,
} from "./persistent-store.js";

const DIRECTORY = path.resolve(process.cwd(), "data/quadrants");
const FIXED_EXPENSES_FILE = path.resolve(process.cwd(), "data/fixed-expenses.json");

async function ensureHydrated() {
  if (!persistentStoreEnabled()) return;
  try {
    await hydrateLocalData({
      quadrantsDir: DIRECTORY,
      fixedExpensesFile: FIXED_EXPENSES_FILE,
      writeFile: (target, content) =>
        fs.writeFile(target, content, { encoding: "utf8", mode: 0o600 }),
      mkdir: (target) =>
        fs.mkdir(target, { recursive: true }).then(() => undefined),
    });
  } catch (error) {
    console.error("[quadrants] hydrate skipped", error);
  }
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ACTIVITIES = new Set(["FOOD", "AMAZON", "CALL_CENTER"]);

export type QuadrantShift = {
  riderName: string;
  date: string;
  start: string;
  endDate: string;
  end: string;
  activity: "FOOD" | "AMAZON" | "CALL_CENTER";
  riderNumber?: number | null;
};
export type NonServiceDay = {
  date: string;
  reason: string;
};

export type HoursSummary = {
  documentedHours?: number;
  estimatedHours?: number;
  totalHoursForCost?: number;
  variableLaborCostEUR?: number;
  hoursByActivity?: Partial<Record<"FOOD" | "AMAZON" | "CALL_CENTER", number>> | null;
  basis?: string;
  referenceWeeks?: number;
  includesFixedMonthlyStaff?: boolean;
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
  /** Días sin servicio: visibles en el cuadrante, excluidos de coste/horas. */
  nonServiceDays?: NonServiceDay[];
  fixedMonthlyStaff: { name: string; grossMonthlyCost: number }[];
  warnings: QuadrantWarning[];
  /** Horas semanales de coste (documentadas o mediana). */
  weeklyHours?: number;
  weeklyHourlyCostEUR?: number;
  weeklyHoursEstimated?: boolean;
  hoursSummary?: HoursSummary;
};

function dateTime(date: string, time: string) {
  return Date.parse(`${date}T${time}:00Z`);
}

export function validateQuadrant(value: unknown): Quadrant {
  if (!value || typeof value !== "object")
    throw new RequestError("El cuadrante debe ser un objeto JSON", 400);
  const q = value as Partial<Quadrant>;
  if (q.schemaVersion !== 1)
    throw new RequestError("schemaVersion debe ser 1", 400);
  if (!Number.isInteger(q.year) || q.year! < 2020 || q.year! > 2100)
    throw new RequestError("Año de cuadrante no válido", 400);
  if (!Number.isInteger(q.week) || q.week! < 1 || q.week! > 53)
    throw new RequestError("Semana de cuadrante no válida", 400);
  if (!q.weekStart?.match(DATE) || !q.weekEndExclusive?.match(DATE))
    throw new RequestError("Las fechas del cuadrante no son válidas", 400);
  if (Date.parse(q.weekEndExclusive) - Date.parse(q.weekStart) !== 7 * 864e5)
    throw new RequestError(
      "El cuadrante debe abarcar exactamente siete días",
      400,
    );
  if (q.timezone !== "Europe/Madrid")
    throw new RequestError("La zona horaria debe ser Europe/Madrid", 400);
  const estimated = q.weeklyHoursEstimated === true;
  if (estimated) {
    if (typeof q.weeklyHours !== "number" || q.weeklyHours <= 0 || q.weeklyHours > 2000)
      throw new RequestError("weeklyHours estimado no es válido", 400);
    if (!Array.isArray(q.shifts))
      throw new RequestError("shifts debe ser una lista", 400);
    if (q.shifts.length)
      throw new RequestError(
        "Una semana estimada no puede incluir turnos inventados",
        400,
      );
    if (q.source == null || q.source === "")
      (q as { source: string }).source = "ESTIMATED_MEDIAN";
  } else if (typeof q.source !== "string" || !q.source.trim()) {
    throw new RequestError("Falta el nombre del documento de origen", 400);
  }
  if (
    typeof q.hourlyCost !== "number" ||
    q.hourlyCost < 0 ||
    q.hourlyCost > 100
  )
    throw new RequestError("El coste por hora no es válido", 400);
  if (!Array.isArray(q.shifts))
    throw new RequestError("El cuadrante no contiene turnos", 400);
  if (!estimated && !q.shifts.length)
    throw new RequestError("El cuadrante no contiene turnos", 400);
  for (const [index, shift] of q.shifts.entries()) {
    if (
      !shift ||
      typeof shift.riderName !== "string" ||
      !shift.riderName.trim()
    )
      throw new RequestError(`Turno ${index + 1}: falta el rider`, 400);
    if (!shift.date?.match(DATE) || !shift.endDate?.match(DATE))
      throw new RequestError(`Turno ${index + 1}: fecha no válida`, 400);
    if (!shift.start?.match(TIME) || !shift.end?.match(TIME))
      throw new RequestError(`Turno ${index + 1}: hora no válida`, 400);
    if (!ACTIVITIES.has(shift.activity))
      throw new RequestError(`Turno ${index + 1}: actividad no válida`, 400);
    if (shift.date < q.weekStart! || shift.date >= q.weekEndExclusive!)
      throw new RequestError(`Turno ${index + 1}: fuera de la semana`, 400);
    const duration =
      dateTime(shift.endDate, shift.end) - dateTime(shift.date, shift.start);
    if (duration <= 0 || duration > 24 * 3600e3)
      throw new RequestError(`Turno ${index + 1}: duración no válida`, 400);
  }
  if (!Array.isArray(q.fixedMonthlyStaff) || !Array.isArray(q.warnings))
    throw new RequestError("Personal fijo o avisos no válidos", 400);
  if (q.nonServiceDays !== undefined) {
    if (!Array.isArray(q.nonServiceDays))
      throw new RequestError("nonServiceDays debe ser una lista", 400);
    for (const [index, day] of q.nonServiceDays.entries()) {
      if (!day || typeof day !== "object")
        throw new RequestError(`nonServiceDays ${index + 1}: inválido`, 400);
      if (!day.date?.match(DATE))
        throw new RequestError(`nonServiceDays ${index + 1}: fecha no válida`, 400);
      if (day.date < q.weekStart! || day.date >= q.weekEndExclusive!)
        throw new RequestError(
          `nonServiceDays ${index + 1}: fuera de la semana`,
          400,
        );
      if (typeof day.reason !== "string" || !day.reason.trim())
        throw new RequestError(`nonServiceDays ${index + 1}: falta el motivo`, 400);
    }
  }
  return q as Quadrant;
}

function filename(year: number, week: number) {
  return `${year}-W${String(week).padStart(2, "0")}.json`;
}

export function quadrantSummary(q: Quadrant) {
  const hours = { FOOD: 0, AMAZON: 0, CALL_CENTER: 0 };
  for (const shift of q.shifts)
    hours[shift.activity] +=
      (dateTime(shift.endDate, shift.end) - dateTime(shift.date, shift.start)) /
      3600e3;
  if (q.weeklyHoursEstimated && q.weeklyHours) {
    // Sin desglose por actividad: el coste variable estimado se imputa a FOOD.
    hours.FOOD = q.weeklyHours;
  }
  return {
    year: q.year,
    week: q.week,
    weekStart: q.weekStart,
    weekEndExclusive: q.weekEndExclusive,
    source: q.source,
    hourlyCost: q.hourlyCost,
    shiftCount: q.shifts.length,
    riderCount: new Set(q.shifts.map((shift) => shift.riderName)).size,
    warnings: q.warnings,
    hours,
    weeklyHours: q.weeklyHours,
    weeklyHoursEstimated: q.weeklyHoursEstimated === true,
    weeklyHourlyCostEUR: q.weeklyHourlyCostEUR,
  };
}

export async function listQuadrants(includeFull = false) {
  await ensureHydrated();
  await fs.mkdir(DIRECTORY, { recursive: true });
  const files = (await fs.readdir(DIRECTORY))
    .filter((name) => /^\d{4}-W\d{2}\.json$/.test(name))
    .sort()
    .reverse();
  const quadrants: Quadrant[] = [];
  for (const name of files) {
    try {
      quadrants.push(
        validateQuadrant(
          JSON.parse(await fs.readFile(path.join(DIRECTORY, name), "utf8")),
        ),
      );
    } catch {
      // An invalid local file is omitted instead of breaking the whole listing.
    }
  }
  return { rows: includeFull ? quadrants : quadrants.map(quadrantSummary) };
}

export async function saveQuadrant(value: unknown, year: number, week: number) {
  const quadrant = validateQuadrant(value);
  if (quadrant.year !== year || quadrant.week !== week)
    throw new RequestError("La semana de la ruta no coincide con el JSON", 400);
  await ensureHydrated();
  await fs.mkdir(DIRECTORY, { recursive: true });
  const name = filename(year, week);
  const target = path.join(DIRECTORY, name);
  const payload = `${JSON.stringify(quadrant, null, 2)}\n`;
  const temporary = `${target}.tmp`;
  await fs.writeFile(temporary, payload, {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.rename(temporary, target);
  try {
    await remotePutFile(
      `backend/data/quadrants/${name}`,
      payload,
      `chore(data): save quadrant ${name}`,
    );
  } catch (error) {
    console.error("[quadrants] remote save failed", error);
  }
  return { saved: true, quadrant, summary: quadrantSummary(quadrant) };
}

export async function deleteQuadrant(year: number, week: number) {
  await ensureHydrated();
  const name = filename(year, week);
  const target = path.join(DIRECTORY, name);
  try {
    await fs.unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new RequestError("El cuadrante no existe", 404);
    throw error;
  }
  try {
    await remoteDeleteFile(
      `backend/data/quadrants/${name}`,
      `chore(data): delete quadrant ${name}`,
    );
  } catch (error) {
    console.error("[quadrants] remote delete failed", error);
  }
  return { deleted: true };
}
