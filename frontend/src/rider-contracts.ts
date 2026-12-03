/** Horas contratadas/semana por nombre normalizado + alias del cuadrante. */

/**
 * Metálico / hora extra (fuera de CTP), sin SS.
 * El rider cobra 6,80 €/h en efectivo en esas horas.
 */
export const CASH_HOURLY_RATE = 6.8;

/**
 * Devengo medio €/h en nómina CTP (sep-2026, sin Maribel):
 * salario + P.P. extra ≈ 7,16 €/h (no es 6,80).
 */
export const PAYROLL_GROSS_HOURLY_RATE = 7.16;

/**
 * Coste empresa medio €/h contratada desde nómina sep-2026
 * (devengo + SS empresa) / horas CTP ≈ 10,01 €/h.
 * No usar 6,80×1,32: la nómina cotiza sobre bases y lleva prorrata.
 */
export const DEFAULT_CONTRACTED_RATE = 10.01;

/** Hora extra = metálico sin SS. */
export const DEFAULT_EXTRA_RATE = CASH_HOURLY_RATE;

/** Antiguo modelo de simulación (PDF W48); ya no es el default del dash. */
export const LEGACY_SIM_EXTRA_RATE = 7.5;
export const LEGACY_SIM_CONTRACTED_RATE = 9.91;

export const LABOR_RATE_SIMULATION_NOTE =
  `Real: contratadas ${DEFAULT_CONTRACTED_RATE.toFixed(2).replace(".", ",")} €/h (coste empresa nómina) · extras ${DEFAULT_EXTRA_RATE.toFixed(2).replace(".", ",")} €/h sin SS.`;

const ALIASES: Record<string, string> = {
  adrian: "adrian meliton rodriguez",
  alvaro: "alvaro moreno quinones",
  "alvaro esparra": "alvaro esparragoso roman",
  "alvaro lopez": "alvaro lopez cuevas",
  andres: "andres vega fernandez",
  "angel jesus": "angel jesus delgado valdivieso",
  "antonio manuel": "antonio manue ruiz maqueda",
  "antonio ruiz": "antonio manue ruiz maqueda",
  dani: "daniel anaya mulero",
  "david diaz": "david diaz marin",
  "david montoy": "david montoya aguilar",
  "david montoya": "david montoya aguilar",
  eric: "eric garcia pinero",
  "francisco gomez": "francisco gomez molina",
  "jesus jaen": "jesus jaen rubio",
  "jesus sanchez": "jesus sanchez barrera",
  "jose luis": "jose luis marchena sanchez",
  "j0se luis": "jose luis marchena sanchez",
  juan: "juan pena serrano",
  "juan antonio": "juan antonio valderrama bustillo",
  "juan pena": "juan pena serrano",
  "manuel ayala": "manuel ayala",
  "manuel baena": "manuel baena boza",
  "manuel muniz": "manuel muniz doblado",
  "manuel ramos": "manuel ramos campos",
  "mario jaen": "mario jaen rubio",
  miguel: "miguel antonio cava gonzalez",
  "miguel atienza": "miguel atienza gomez",
  "miguel cava": "miguel antonio cava gonzalez",
  paco: "francisco gomez molina",
  "pablo canovas": "pablo canovas torres",
  taoufyq: "taoufyq baallal",
  yasmani: "yasmani ledesma perez",
};

/**
 * CTP×40 desde vida laboral CCC Top Innova Utrera (Nº TRAB 2026).
 * Actualizado dic-2026: altas que faltaban + corrección de coeficientes.
 */
const WEEKLY_HOURS: Record<string, number> = {
  "adrian meliton rodriguez": 2,
  "alvaro esparragoso roman": 4,
  "alvaro lopez cuevas": 2,
  "alvaro moreno quinones": 4,
  "andres vega fernandez": 4,
  "angel jesus delgado valdivieso": 4,
  "antonio manue ruiz maqueda": 4,
  "daniel anaya mulero": 2,
  "david diaz marin": 4,
  "david montoya aguilar": 4,
  "eric garcia pinero": 4,
  "francisco gomez molina": 4,
  "jesus jaen rubio": 4,
  "jesus sanchez barrera": 4,
  "jose luis marchena sanchez": 4,
  "juan antonio valderrama bustillo": 4,
  "juan pena serrano": 4,
  "manuel ayala": 2, // asimilado a Adrián Melitón
  "manuel baena boza": 4,
  "manuel muniz doblado": 4,
  "manuel ramos campos": 2,
  "mario jaen rubio": 4,
  "miguel antonio cava gonzalez": 6,
  "miguel atienza gomez": 4,
  "pablo canovas torres": 4,
  "taoufyq baallal": 4,
  "yasmani ledesma perez": 4,
};

export function normalizeContractName(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function resolveContractKey(riderName: string) {
  const key = normalizeContractName(riderName);
  return ALIASES[key] ?? key;
}

/** Horas contratadas/semana; 0 si no hay ficha (todas cuentan como extra). */
export function weeklyContractHours(riderName: string): number {
  const key = resolveContractKey(riderName);
  return WEEKLY_HOURS[key] ?? 0;
}

export function hasKnownContract(riderName: string) {
  return resolveContractKey(riderName) in WEEKLY_HOURS;
}

/**
 * Personal de call/admin con coste fijo mensual (no horario de rider).
 * Sus horas de cuadrante no entran en el coste laboral variable.
 * Maribel = María Isabel Mejías: tampoco en conciliación de nóminas/transferencias de riders.
 */
const EXCLUDED_HOURLY_LABOR = [
  "edelmira",
  "maria jose",
  "maribel",
  "maria isabel",
  "mejias",
] as const;

export function isExcludedFromHourlyLabor(riderName: string) {
  const key = normalizeContractName(riderName);
  if (!key) return false;
  return EXCLUDED_HOURLY_LABOR.some(
    (token) =>
      key === token ||
      key.startsWith(`${token} `) ||
      key.includes(` ${token}`) ||
      key.includes(token),
  );
}
