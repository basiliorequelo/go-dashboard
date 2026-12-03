import { useEffect, useMemo, useState } from "react";
import { CalendarRange, TrendingUp } from "lucide-react";
import { apiHeaders } from "./auth";
import {
  foodHoursInRange,
  type Quadrant,
} from "./quadrants-api";
import {
  selectedExpenseCost,
  type ExpenseMode,
} from "./expense-model";
import type { FixedExpense } from "./fixed-expenses";
import { helpFor, InfoTip } from "./info-tip";
import { computeLaborCost } from "./labor-cost";
import {
  DEFAULT_PRODUCTIVITY_BONUS_MONTHLY,
  PRODUCTIVITY_BONUS_PER_ORDER,
  PRODUCTIVITY_BONUS_THRESHOLD,
  computeProductivityBonus,
  prorateMonthlyProductivityBonus,
} from "./productivity-bonus";
import {
  DEFAULT_CONTRACTED_RATE,
  DEFAULT_EXTRA_RATE,
  LABOR_RATE_SIMULATION_NOTE,
} from "./rider-contracts";
import type { RiderOrderEtaRow } from "./api";

/** Totales sin céntimos; tarifas (p. ej. 9,91) con `digits = 2` para no redondear a 10 €. */
const EUR = (value: number, digits = 0) =>
  new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);

const NUM = (value: number, digits = 0) =>
  new Intl.NumberFormat("es-ES", { maximumFractionDigits: digits }).format(value);

const MONTH_LABEL = new Intl.DateTimeFormat("es-ES", {
  month: "short",
  year: "numeric",
});

type MonthRow = {
  month: string;
  orders: number;
  goOrders: number;
  subtotal: number | null;
  commission: number | null;
  goDeliveryRevenue: number | null;
  commercialRevenueGO: number | null;
};

function monthEndExclusive(monthStart: string) {
  const [year, month] = monthStart.split("-").map(Number);
  const next =
    month === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return next;
}

function clipRange(from: string, to: string, windowFrom: string, windowTo: string) {
  const start = from > windowFrom ? from : windowFrom;
  const end = to < windowTo ? to : windowTo;
  return start < end ? { from: start, to: end } : null;
}

function isoLocal(value: Date) {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysIso(value: string, days: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return isoLocal(date);
}

function defaultAnnualRange() {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const year = now.getFullYear();
  const tomorrow = addDaysIso(isoLocal(now), 1);
  // Si estamos en el primer trimestre, mostrar el año anterior completo.
  if (now.getMonth() < 3) {
    return { from: `${year - 1}-01-01`, to: `${year}-01-01` };
  }
  return { from: `${year}-01-01`, to: tomorrow };
}

const YEAR_PRESETS = () => {
  const year = new Date().getFullYear();
  const today = isoLocal(new Date());
  const tomorrow = addDaysIso(today, 1);
  const last12From = (() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    return isoLocal(d);
  })();
  return [
    {
      id: "y2025",
      label: "2025 completo",
      from: "2025-01-01",
      to: "2026-01-01",
    },
    {
      id: "y2026",
      label: "2026 hasta hoy",
      from: "2026-01-01",
      to: tomorrow,
    },
    {
      id: "last12",
      label: "Últimos 12 meses",
      from: last12From,
      to: tomorrow,
    },
    {
      id: `y${year - 1}`,
      label: `${year - 1} completo`,
      from: `${year - 1}-01-01`,
      to: `${year}-01-01`,
    },
  ].filter(
    (preset, index, list) =>
      list.findIndex((row) => row.from === preset.from && row.to === preset.to) ===
      index,
  );
};

export function AnnualOverview({
  live,
  quadrants,
  fixedExpenses,
  expenseMode,
  monthlyEstimate,
  laborFlatMode,
  setLaborFlatMode,
  laborFlatRate,
  setLaborFlatRate,
  productivityBonusFlatMode,
  setProductivityBonusFlatMode,
  productivityBonusMonthly,
  setProductivityBonusMonthly,
}: {
  live: boolean;
  quadrants: Quadrant[];
  fixedExpenses: FixedExpense[];
  expenseMode: ExpenseMode;
  monthlyEstimate: number;
  laborFlatMode: boolean;
  setLaborFlatMode: (value: boolean) => void;
  laborFlatRate: number;
  setLaborFlatRate: (value: number) => void;
  productivityBonusFlatMode: boolean;
  setProductivityBonusFlatMode: (value: boolean) => void;
  productivityBonusMonthly: number;
  setProductivityBonusMonthly: (value: number) => void;
}) {
  const initial = defaultAnnualRange();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [rows, setRows] = useState<MonthRow[]>([]);
  const [orderEtas, setOrderEtas] = useState<RiderOrderEtaRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const presets = useMemo(() => YEAR_PRESETS(), []);

  useEffect(() => {
    if (!live) {
      setRows([]);
      setOrderEtas([]);
      setError("Activa MySQL real para cargar la visión anual.");
      return;
    }
    const controller = new AbortController();
    const query = new URLSearchParams({ from, to, cityId: "1" });
    setLoading(true);
    setError("");

    const monthWindows: { from: string; to: string }[] = [];
    let cursor = from.slice(0, 7) + "-01";
    if (cursor < from) {
      const [y, m] = from.split("-").map(Number);
      cursor = `${y}-${String(m).padStart(2, "0")}-01`;
    }
    while (cursor < to) {
      const end = monthEndExclusive(cursor);
      const clipped = clipRange(cursor, end, from, to);
      if (clipped) monthWindows.push(clipped);
      cursor = end;
    }

    const load = async () => {
      const overviewRes = await fetch(`/api/overview/monthly?${query}`, {
        headers: apiHeaders(),
        signal: controller.signal,
      });
      const overviewBody = (await overviewRes.json().catch(() => ({}))) as {
        error?: string;
        rows?: MonthRow[];
      };
      if (!overviewRes.ok)
        throw new Error(overviewBody.error || `Error HTTP ${overviewRes.status}`);
      setRows(overviewBody.rows ?? []);

      // ETAs por mes (mismo endpoint que Flota) para el plus real 0,40 €.
      const etaChunks = await Promise.all(
        monthWindows.map(async (window) => {
          const etaQuery = new URLSearchParams({
            from: window.from,
            to: window.to,
            cityId: "1",
          });
          const response = await fetch(`/api/riders/order-etas?${etaQuery}`, {
            headers: apiHeaders(),
            signal: controller.signal,
          });
          if (!response.ok) return [] as RiderOrderEtaRow[];
          const body = (await response.json().catch(() => ({}))) as {
            rows?: RiderOrderEtaRow[];
          };
          return body.rows ?? [];
        }),
      );
      setOrderEtas(etaChunks.flat());
    };

    load()
      .catch((cause) => {
        if ((cause as Error).name === "AbortError") return;
        setRows([]);
        setOrderEtas([]);
        setError(
          cause instanceof Error ? cause.message : "No se pudo cargar el resumen",
        );
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [from, to, live]);

  const months = useMemo(() => {
    const byKey = new Map(rows.map((row) => [row.month.slice(0, 7), row]));
    // Rellenar meses del rango aunque no haya pedidos.
    const filled: {
      key: string;
      label: string;
      from: string;
      to: string;
      revenue: MonthRow | undefined;
    }[] = [];
    let cursor = from.slice(0, 7) + "-01";
    if (cursor < from) {
      const [y, m] = from.split("-").map(Number);
      cursor = `${y}-${String(m).padStart(2, "0")}-01`;
    }
    while (cursor < to) {
      const end = monthEndExclusive(cursor);
      const clipped = clipRange(cursor, end, from, to);
      if (clipped) {
        filled.push({
          key: cursor.slice(0, 7),
          label: MONTH_LABEL.format(new Date(`${cursor}T12:00:00`)),
          from: clipped.from,
          to: clipped.to,
          revenue: byKey.get(cursor.slice(0, 7)),
        });
      }
      cursor = end;
    }
    return filled.map((month) => {
      const commission = month.revenue?.commission ?? 0;
      const goDeliveryRevenue = month.revenue?.goDeliveryRevenue ?? 0;
      const commercial =
        month.revenue?.commercialRevenueGO ??
        commission + goDeliveryRevenue;
      const labor = computeLaborCost(quadrants, month.from, month.to, {
        mode: laborFlatMode ? "flat" : "real",
        flatRate: laborFlatRate,
        contractedRate: DEFAULT_CONTRACTED_RATE,
        extraRate: DEFAULT_EXTRA_RATE,
      });
      const bonus = productivityBonusFlatMode
        ? prorateMonthlyProductivityBonus(
            productivityBonusMonthly,
            month.from,
            month.to,
          )
        : computeProductivityBonus(
            quadrants,
            orderEtas,
            month.from,
            month.to,
          ).totalBonusEUR;
      const riderCost = labor.totalCost + bonus;
      const foodHours = foodHoursInRange(quadrants, month.from, month.to);
      const laborHours = labor.totalHours;
      const fixed = selectedExpenseCost(
        expenseMode,
        monthlyEstimate,
        fixedExpenses,
        month.from,
        month.to,
      ).net;
      const operating = commercial - riderCost;
      const net = operating - fixed;
      return {
        ...month,
        orders: month.revenue?.orders ?? 0,
        goOrders: month.revenue?.goOrders ?? 0,
        commission,
        goDeliveryRevenue,
        commercial,
        riderCost,
        bonus,
        foodHours,
        laborHours,
        fixed,
        operating,
        net,
        hasQuadrant: laborHours > 0 || foodHours > 0,
      };
    });
  }, [
    rows,
    from,
    to,
    quadrants,
    orderEtas,
    expenseMode,
    monthlyEstimate,
    fixedExpenses,
    laborFlatMode,
    laborFlatRate,
    productivityBonusFlatMode,
    productivityBonusMonthly,
  ]);

  const totals = useMemo(() => {
    const sum = (pick: (row: (typeof months)[number]) => number) =>
      months.reduce((total, row) => total + pick(row), 0);
    return {
      orders: sum((row) => row.orders),
      commission: sum((row) => row.commission),
      goDeliveryRevenue: sum((row) => row.goDeliveryRevenue),
      commercial: sum((row) => row.commercial),
      riderCost: sum((row) => row.riderCost),
      bonus: sum((row) => row.bonus),
      fixed: sum((row) => row.fixed),
      operating: sum((row) => row.operating),
      net: sum((row) => row.net),
      foodHours: sum((row) => row.foodHours),
      laborHours: sum((row) => row.laborHours),
      monthsWithQuadrant: months.filter((row) => row.hasQuadrant).length,
    };
  }, [months]);

  const maxBar = Math.max(
    1,
    ...months.map((row) => Math.max(row.commercial, row.riderCost + row.fixed)),
  );

  return (
    <>
      <div className="notice quadrant-help">
        <TrendingUp size={18} />
        <div>
          Misma lógica que Flota/Restaurantes: ingreso = comisión + envío
          GO_RIDERS; coste laboral unificado del cuadrante (FOOD + Amazon +
          call) + plus; fijos de la rejilla. Tarifas: {LABOR_RATE_SIMULATION_NOTE}{" "}
          Call center solo en gastos fijos (no en €/h).
        </div>
      </div>

      <section className="panel">
        <div className="explainable-heading">
          <h2>Rango anual</h2>
          <InfoTip text={helpFor("Visión anual")} />
        </div>
        <div className="annual-presets">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={
                from === preset.from && to === preset.to ? "active" : undefined
              }
              onClick={() => {
                setFrom(preset.from);
                setTo(preset.to);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="annual-custom-range">
          <label>
            <span>Desde</span>
            <input
              type="date"
              value={from}
              max={to}
              onChange={(event) => {
                const next = event.target.value;
                setFrom(next);
                if (to <= next) setTo(addDaysIso(next, 1));
                else if (
                  (Date.parse(`${to}T12:00:00`) -
                    Date.parse(`${next}T12:00:00`)) /
                    864e5 >
                  366
                )
                  setTo(addDaysIso(next, 366));
              }}
            />
          </label>
          <label>
            <span>Hasta (no incluido)</span>
            <input
              type="date"
              value={to}
              min={addDaysIso(from, 1)}
              max={addDaysIso(from, 366)}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <label>
            <span>Coste/h</span>
            <input
              className="short"
              type="number"
              value={laborFlatRate}
              min={0}
              step={0.25}
              disabled={!laborFlatMode}
              onChange={(event) => setLaborFlatRate(+event.target.value)}
            />
          </label>
          <label className="labor-flat-check">
            <input
              type="checkbox"
              checked={laborFlatMode}
              onChange={(event) => setLaborFlatMode(event.target.checked)}
            />{" "}
            Coste plano (todas las h × Coste/h)
          </label>
          <label>
            <span>Plus €/mes</span>
            <input
              className="short"
              type="number"
              value={productivityBonusMonthly}
              min={0}
              step={10}
              onChange={(event) =>
                setProductivityBonusMonthly(+event.target.value)
              }
              title="Solo se aplica al coste si activas Plus fijo mensual"
            />
          </label>
          <label className="labor-flat-check">
            <input
              type="checkbox"
              checked={productivityBonusFlatMode}
              onChange={(event) =>
                setProductivityBonusFlatMode(event.target.checked)
              }
            />{" "}
            Plus fijo mensual
          </label>
          <span className="annual-range-hint">
            <CalendarRange size={14} /> {from} → {to}
          </span>
        </div>
        <p className="muted" style={{ margin: "8px 0 0" }}>
          {laborFlatMode
            ? `Horas planas: × ${EUR(laborFlatRate, 2)}/h (cuadrante completo).`
            : `Horas reales: ${LABOR_RATE_SIMULATION_NOTE}`}{" "}
          {productivityBonusFlatMode
            ? `Plus fijo: ${EUR(productivityBonusMonthly, 0)}/mes prorrateado.`
            : `Plus real: ped. >${PRODUCTIVITY_BONUS_THRESHOLD} × ${EUR(PRODUCTIVITY_BONUS_PER_ORDER, 2)}/turno (ETA).`}
        </p>
      </section>

      {loading ? (
        <p>Cargando visión anual…</p>
      ) : error ? (
        <p className="form-error">{error}</p>
      ) : (
        <>
          <div className="kpis annual-kpis">
            <div>
              <span>Comisiones GO</span>
              <b>{EUR(totals.commission)}</b>
              <small>Matriz tarifa × modalidad</small>
            </div>
            <div>
              <span>Ingresos envío GO_RIDERS</span>
              <b>{EUR(totals.goDeliveryRevenue)}</b>
              <small>Sin STORE_RIDERS ni incidencia GO</small>
            </div>
            <div>
              <span>Ingreso comercial GO</span>
              <b>{EUR(totals.commercial)}</b>
              <small>
                {EUR(totals.commission)} + {EUR(totals.goDeliveryRevenue)} ·{" "}
                {NUM(totals.orders)} pedidos
              </small>
            </div>
            <div>
              <span>Coste laboral riders</span>
              <b>{EUR(totals.riderCost)}</b>
              <small>
                {NUM(totals.laborHours, 1)} h cuadrante ·{" "}
                {laborFlatMode ? "plano" : "real"} · plus{" "}
                {EUR(totals.bonus)} (
                {productivityBonusFlatMode ? "fijo" : "real 0,40"}) ·{" "}
                {totals.monthsWithQuadrant}/{months.length} meses
              </small>
            </div>
            <div>
              <span>Gastos fijos prorrateados</span>
              <b>{EUR(totals.fixed)}</b>
              <small>
                {expenseMode === "historical-average"
                  ? "Referencia mensual + personal"
                  : "Detalle configurable"}
              </small>
            </div>
            <div>
              <span>Margen neto aproximado</span>
              <b className={totals.net >= 0 ? "positive" : "negative"}>
                {EUR(totals.net)}
              </b>
              <small>
                Operativo {EUR(totals.operating)} − fijos {EUR(totals.fixed)}
              </small>
            </div>
          </div>

          <section className="panel">
            <div className="panelhead">
              <div>
                <h2>Evolución mensual</h2>
                <span>Ingreso comercial frente a costes</span>
              </div>
            </div>
            <div className="annual-chart">
              {months.map((month) => (
                <div key={month.key} className="annual-chart-col">
                  <div className="annual-chart-bars">
                    <i
                      title={`Ingreso ${EUR(month.commercial)}`}
                      style={{
                        height: `${Math.max(2, (month.commercial / maxBar) * 100)}%`,
                      }}
                      className="rev"
                    />
                    <i
                      title={`Costes ${EUR(month.riderCost + month.fixed)}`}
                      style={{
                        height: `${Math.max(2, ((month.riderCost + month.fixed) / maxBar) * 100)}%`,
                      }}
                      className="cost"
                    />
                  </div>
                  <small>{month.label}</small>
                </div>
              ))}
            </div>
            <div className="annual-chart-legend">
              <span>
                <i className="rev" /> Ingreso comercial
              </span>
              <span>
                <i className="cost" /> Riders + fijos
              </span>
            </div>
          </section>

          <section className="panel tablepanel">
            <div className="panelhead">
              <div>
                <h2>Detalle por mes</h2>
                <span>
                  Misma fórmula que Restaurantes: comisión + envío GO − coste
                  laboral − fijos
                </span>
              </div>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th>Pedidos</th>
                    <th>Comisión</th>
                    <th>Envío GO</th>
                    <th>Ingreso GO</th>
                    <th>Horas cuadrante</th>
                    <th>Coste laboral</th>
                    <th>Fijos</th>
                    <th>Margen op.</th>
                    <th>Neto aprox.</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((month) => (
                    <tr key={month.key}>
                      <td>
                        <span className="shop">{month.label}</span>
                      </td>
                      <td>{NUM(month.orders)}</td>
                      <td>{EUR(month.commission)}</td>
                      <td>{EUR(month.goDeliveryRevenue)}</td>
                      <td>{EUR(month.commercial)}</td>
                      <td>
                        {month.hasQuadrant ? NUM(month.laborHours, 1) : "—"}
                      </td>
                      <td>
                        {month.hasQuadrant ? EUR(month.riderCost) : "—"}
                      </td>
                      <td>{EUR(month.fixed)}</td>
                      <td>{EUR(month.operating)}</td>
                      <td>
                        <b className={month.net >= 0 ? "positive" : "negative"}>
                          {EUR(month.net)}
                        </b>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td>{NUM(totals.orders)}</td>
                    <td>{EUR(totals.commission)}</td>
                    <td>{EUR(totals.goDeliveryRevenue)}</td>
                    <td>{EUR(totals.commercial)}</td>
                    <td>{NUM(totals.laborHours, 1)}</td>
                    <td>{EUR(totals.riderCost)}</td>
                    <td>{EUR(totals.fixed)}</td>
                    <td>{EUR(totals.operating)}</td>
                    <td>
                      <b className={totals.net >= 0 ? "positive" : "negative"}>
                        {EUR(totals.net)}
                      </b>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
