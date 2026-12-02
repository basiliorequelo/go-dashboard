export class RequestError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function dateRange(query: Record<string, unknown>, maxDays: number) {
  const to =
    typeof query.to === "string"
      ? query.to
      : new Date().toISOString().slice(0, 10);
  const fallback = new Date(`${to}T00:00:00Z`);
  fallback.setUTCDate(fallback.getUTCDate() - 30);
  const from =
    typeof query.from === "string"
      ? query.from
      : fallback.toISOString().slice(0, 10);
  if (!ISO_DATE.test(from) || !ISO_DATE.test(to))
    throw new RequestError("from y to deben usar YYYY-MM-DD");
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end)
    throw new RequestError("Intervalo de fechas inválido");
  const days = Math.floor((end - start) / 86_400_000);
  if (days < 1)
    throw new RequestError(
      "El final del intervalo debe ser posterior al inicio",
    );
  if (days > maxDays)
    throw new RequestError(`El intervalo máximo es ${maxDays} días`);
  return { from, to, days };
}

export function paging(query: Record<string, unknown>) {
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.pageSize ?? 50);
  if (!Number.isInteger(page) || page < 1)
    throw new RequestError("page debe ser un entero positivo");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200)
    throw new RequestError("pageSize debe estar entre 1 y 200");
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function cityId(query: Record<string, unknown>) {
  const value = Number(query.cityId ?? 1);
  if (!Number.isInteger(value) || value < 1)
    throw new RequestError("cityId debe ser un entero positivo");
  return value;
}
