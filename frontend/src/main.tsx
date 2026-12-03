import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertTriangle,
  Boxes,
  CalendarDays,
  CalendarRange,
  Download,
  LayoutDashboard,
  PackageCheck,
  Search,
  Settings as SettingsIcon,
  Store,
  Truck,
  WalletCards,
} from "lucide-react";
import { AnnualOverview } from "./annual-overview";
import "./annual-overview.css";
import history from "./demo-history.json";
import fleetJson from "./fleet-demo.json";
import quadrant38 from "./quadrant-week-38.json";
import {
  amazonRevenue,
  isInRange,
  monday,
  orderEconomics,
  weekInRange,
  type DeliveryType,
  type IssueType,
} from "./domain";
import "./style.css";
import "./consolidated.css";
import { API_TOKEN, apiHeaders } from "./auth";
import { useLiveData, type CashRow, type IssueRow } from "./api";
import { ConnectionControls } from "./connection-controls";
import { DateRangePicker } from "./date-range-picker";
import { helpFor, InfoTip } from "./info-tip";
import { Quadrants } from "./quadrants";
import {
  billableShifts,
  foodHoursInRange as quadrantFoodHoursInRange,
  shiftHours,
  useQuadrants,
  weekOverlapDays,
  type Quadrant,
} from "./quadrants-api";
import {
  allocateRiderCostBySlot,
  type CostAllocationResult,
} from "./cost-allocation";
import {
  blendedRateByWeek,
  computeLaborCost,
  type LaborCostMode,
} from "./labor-cost";
import {
  DEFAULT_CONTRACTED_RATE,
  DEFAULT_EXTRA_RATE,
  isExcludedFromHourlyLabor,
} from "./rider-contracts";
import {
  DEFAULT_PRODUCTIVITY_BONUS_MONTHLY,
  PRODUCTIVITY_BONUS_PER_ORDER,
  PRODUCTIVITY_BONUS_THRESHOLD,
  computeProductivityBonus,
  prorateMonthlyProductivityBonus,
} from "./productivity-bonus";
import type { RiderOrderEtaRow } from "./api";
import "./live.css";
import "./finance.css";
import "./staffing-plan.css";
import "./staffing-detail.css";
import { downloadNovemberStaffingMap, downloadNovemberStaffingShifts, NOVEMBER_STAFFING, NOVEMBER_STAFFING_SLOTS, staffingColor, staffingShifts, staffingSummary } from "./november-staffing";
import {
  loadFixedExpenses,
  loadSharedFixedExpenses,
  monthlyAmounts,
  prorateFixedExpenses,
  saveFixedExpenses,
  saveSharedFixedExpenses,
  type FixedExpense,
} from "./fixed-expenses";
import { SettingsView } from "./settings";
import {
  REAL_MONTHLY_AVERAGE,
  personnelMonthlyCost,
  prorateMonthlyTotal,
  selectedExpenseCost,
  type ExpenseMode,
} from "./expense-model";
type Page =
  | "summary"
  | "annual"
  | "stores"
  | "fleet"
  | "quadrants"
  | "amazon"
  | "issues"
  | "cash"
  | "settings";
type StoreRow = {
  week: string;
  storeId: number;
  name: string;
  orders: number;
  subtotal: number;
  deliveryFee: number;
  goDeliveryRevenue?: number;
  commission: number;
  go: number;
  store: number;
  pickup: number;
  subtotalGo?: number;
  subtotalStore?: number;
  subtotalPickup?: number;
  commissionGo?: number;
  commissionStore?: number;
  commissionPickup?: number;
  storeDeliveryFee?: number;
  storeFeeType?: "PERCENT" | "FIXED" | null;
  managementRate?: number;
  deliveryGoRate?: number;
  deliveryStoreRate?: number;
  pickupRate?: number;
  appGoOrders?: number;
  appStoreOrders?: number;
  appPickupOrders?: number;
  enteredGoOrders?: number;
  enteredStoreOrders?: number;
  enteredPickupOrders?: number;
  appGoSubtotal?: number;
  appStoreSubtotal?: number;
  appPickupSubtotal?: number;
  enteredGoSubtotal?: number;
  enteredStoreSubtotal?: number;
  enteredPickupSubtotal?: number;
  appGoCommission?: number;
  appStoreCommission?: number;
  appPickupCommission?: number;
  enteredGoCommission?: number;
  enteredStoreCommission?: number;
  enteredPickupCommission?: number;
  sourceWeeks?: string[];
};
type Rider = {
  week: number;
  weekStart?: string;
  name: string;
  orders: number;
  food: number;
  amazon: number;
  call?: number;
};
type Logs = Record<string, number>;
let stores = history as StoreRow[],
  fleet = fleetJson as unknown as {
    orders: [string, number][];
    goOrders?: [string, number][];
    etaGoOrders?: [string, number][];
    riders: Rider[];
  },
  isLiveView = false,
  liveIssueSummary = "";
const demoStores = stores,
  demoFleet = fleet;
const EUR = (n: number) =>
    new Intl.NumberFormat("es-ES", {
      style: "currency",
      currency: "EUR",
    }).format(n),
  NUM = (n: number, d = 0) =>
    new Intl.NumberFormat("es-ES", {
      maximumFractionDigits: d,
      minimumFractionDigits: d,
    }).format(n),
  sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((v, x) => v + f(x), 0);
const normalizeName = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
const MIN_STORE_GO_ORDERS_FOR_MARGIN = 10;
const STORE_SUM_FIELDS = [
  "orders", "subtotal", "deliveryFee", "goDeliveryRevenue", "commission",
  "go", "store", "pickup", "subtotalGo", "subtotalStore", "subtotalPickup",
  "commissionGo", "commissionStore", "commissionPickup", "storeDeliveryFee",
  "appGoOrders", "appStoreOrders", "appPickupOrders", "enteredGoOrders",
  "enteredStoreOrders", "enteredPickupOrders", "appGoSubtotal",
  "appStoreSubtotal", "appPickupSubtotal", "enteredGoSubtotal",
  "enteredStoreSubtotal", "enteredPickupSubtotal", "appGoCommission",
  "appStoreCommission", "appPickupCommission", "enteredGoCommission",
  "enteredStoreCommission", "enteredPickupCommission",
] as const satisfies readonly (keyof StoreRow)[];

function aggregateStores(rows: readonly StoreRow[]): StoreRow[] {
  const grouped = new Map<number, StoreRow>();
  for (const row of rows) {
    const current = grouped.get(row.storeId);
    if (!current) {
      grouped.set(row.storeId, { ...row, week: "period", sourceWeeks: [row.week] });
      continue;
    }
    for (const field of STORE_SUM_FIELDS) {
      const target = current as unknown as Record<string, unknown>;
      target[field] = Number(current[field] ?? 0) + Number(row[field] ?? 0);
    }
    if (!current.sourceWeeks?.includes(row.week)) current.sourceWeeks?.push(row.week);
  }
  return [...grouped.values()];
}
const EXPENSE_MODE_STORAGE_KEY = "go-direction-expense-mode-v1";
const MONTHLY_ESTIMATE_STORAGE_KEY = "go-direction-monthly-expense-estimate-v1";
const DATE_RANGE_STORAGE_KEY = "go-direction-date-range-v1";

function loadStoredDateRange(): { from: string; to: string } {
  try {
    const raw = localStorage.getItem(DATE_RANGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { from?: string; to?: string };
      if (
        parsed.from &&
        parsed.to &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.from) &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.to) &&
        parsed.to > parsed.from
      )
        return { from: parsed.from, to: parsed.to };
    }
  } catch {
    /* ignore corrupt storage */
  }
  const end = new Date();
  end.setHours(12, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - 14);
  const iso = (value: Date) => {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };
  return { from: iso(start), to: iso(end) };
}
const shiftIso = (value: string, days: number) => {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"],
  START: Record<number, string> = {
    37: "2026-09-07",
    38: "2026-09-14",
    39: "2026-09-21",
  };
const PAGE_HELP: Record<Page, string> = {
  summary:
    "Vista general del estado de las fuentes. Distingue datos reales, históricos, manuales y pendientes de conciliación.",
  annual:
    "Visión agregada hasta 12 meses: ingreso comercial MySQL, coste de riders por cuadrante y gastos fijos prorrateados para estimar el beneficio anual.",
  stores:
    "Analiza ventas, comisión, delivery fee y margen operativo estimado por restaurante y modalidad.",
  fleet:
    "Cruza pedidos GO_RIDERS, cuadrantes y coste por hora para estudiar cobertura, productividad y coste operativo.",
  quadrants:
    "Gestiona los turnos semanales usados para calcular horas, cobertura y costes sin modificar MySQL.",
  amazon:
    "Registro manual de paquetes Amazon e ingreso calculado a 0,80 € sin IVA por paquete.",
  issues:
    "Resume incidencias reales y permite simular cómo afectan al reconocimiento de comisión y envío.",
  cash: "Visualiza la actividad de cobro registrada por día y método, separando PAY_IN_STORE y los importes pendientes de conciliación bancaria.",
  settings:
    "Elige entre una estimación mensual global basada en gastos reales o el detalle configurable. Solo se aplica un método y se prorratea por los días del período.",
};
const fleetWeek = (d: string) =>
    d <= "2026-09-13" ? 37 : d <= "2026-09-20" ? 38 : 39,
  day = (d: string) => (new Date(d + "T12:00:00").getDay() + 6) % 7;
function csv(name: string, head: string[], rows: (string | number)[][]) {
  const data = [head, ...rows]
      .map((r) =>
        r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(";"),
      )
      .join("\r\n"),
    a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", data], { type: "text/csv" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
function Panel(p: {
  title?: string;
  help?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + (p.className || "")}>
      {p.title && (
        <div className="explainable-heading">
          <h2>{p.title}</h2>
          <InfoTip text={p.help ?? helpFor(p.title)} />
        </div>
      )}
      {p.children}
    </section>
  );
}
function MetricHelpLabel({
  label,
  help,
}: {
  label: string;
  help: string;
}) {
  return (
    <div className="metric-help-label">
      <span>{label}</span>
      <InfoTip text={help} label={`Qué significa ${label}`} />
    </div>
  );
}
function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice">
      <AlertTriangle size={18} />
      <div>{children}</div>
    </div>
  );
}
function Kpis({ x }: { x: [string, string, string?, string?][] }) {
  return (
    <div className="kpis">
      {x.map((a) => (
        <div className="kpi" key={a[0]}>
          <div className="kpi-label">
            <span>{a[0]}</span>
            <InfoTip text={a[3] ?? helpFor(a[0])} />
          </div>
          <strong>{a[1]}</strong>
          <small>{a[2]}</small>
        </div>
      ))}
    </div>
  );
}
function OrderOriginBreakdown({
  row,
  mode,
}: {
  row: StoreRow;
  mode: "GO" | "STORE" | "PICKUP";
}) {
  const app =
      mode === "GO"
        ? {
            orders: row.appGoOrders,
            subtotal: row.appGoSubtotal,
            commission: row.appGoCommission,
            rate: row.managementRate,
          }
        : mode === "STORE"
          ? {
              orders: row.appStoreOrders,
              subtotal: row.appStoreSubtotal,
              commission: row.appStoreCommission,
              rate: row.deliveryStoreRate,
            }
          : {
              orders: row.appPickupOrders,
              subtotal: row.appPickupSubtotal,
              commission: row.appPickupCommission,
              rate: row.pickupRate,
            },
    entered =
      mode === "GO"
        ? {
            orders: row.enteredGoOrders,
            subtotal: row.enteredGoSubtotal,
            commission: row.enteredGoCommission,
            rate: row.deliveryGoRate,
          }
        : mode === "STORE"
          ? {
              orders: row.enteredStoreOrders,
              subtotal: row.enteredStoreSubtotal,
              commission: row.enteredStoreCommission,
              rate: 0,
            }
          : {
              orders: row.enteredPickupOrders,
              subtotal: row.enteredPickupSubtotal,
              commission: row.enteredPickupCommission,
              rate: 0,
            };
  const rate = (value?: number) =>
    value === 0
      ? "Sin comisión GO"
      : value === undefined
        ? "No disponible"
        : row.storeFeeType === "FIXED"
          ? `${EUR(value)}/pedido`
          : `${NUM(value, 2)} %`;
  return (
    <div className="origin-breakdown">
      {[
        ["Entró por GO", app],
        ["Introducido por tienda", entered],
      ].map(([label, values]) => {
        const item = values as typeof app;
        return (
          <div className="origin-row" key={label as string}>
            <div>
              <b>{label as string}</b>
              <small>{NUM(item.orders ?? 0)} pedidos</small>
            </div>
            <span>
              Subtotal <b>{EUR(item.subtotal ?? 0)}</b>
            </span>
            <span>
              Tarifa <b>{rate(item.rate)}</b>
            </span>
            <span>
              Comisión <strong>{EUR(item.commission ?? 0)}</strong>
            </span>
          </div>
        );
      })}
    </div>
  );
}
function Stores({
  from,
  to,
  riderCostAllocation,
  quadrantWeeks,
  fixedCostForPeriod,
  fixedExpenses,
  expenseMode,
  monthlyEstimate,
  quadrants,
  riderOrderEtas,
  laborFlatMode,
  laborFlatRate,
  productivityBonusFlatMode,
  productivityBonusMonthly,
}: {
  from: string;
  to: string;
  riderCostAllocation: CostAllocationResult;
  quadrantWeeks: ReadonlySet<string>;
  fixedCostForPeriod: number;
  fixedExpenses: FixedExpense[];
  expenseMode: ExpenseMode;
  monthlyEstimate: number;
  quadrants: Quadrant[];
  riderOrderEtas: RiderOrderEtaRow[];
  laborFlatMode: boolean;
  laborFlatRate: number;
  productivityBonusFlatMode: boolean;
  productivityBonusMonthly: number;
}) {
  const weeks = [...new Set(stores.map((x) => x.week))].sort().reverse(),
    [week, setWeek] = useState("all"),
    [comparisonEnabled, setComparisonEnabled] = useState(false),
    [compareFrom, setCompareFrom] = useState(shiftIso(from, -7)),
    [compareTo, setCompareTo] = useState(from),
    [q, setQ] = useState(""),
    [open, setOpen] = useState("");
  const visibleWeeks = weeks;
  const analysisFrom =
    week === "all" ? from : week > from ? week : from;
  const analysisTo =
    week === "all"
      ? to
      : shiftIso(week, 7) < to
        ? shiftIso(week, 7)
        : to;
  const analysisDays = Math.max(
    1,
    Math.round(
      (Date.parse(`${analysisTo}T12:00:00Z`) -
        Date.parse(`${analysisFrom}T12:00:00Z`)) /
        864e5,
    ),
  );
  const periodRows = stores.filter(
    (row) => week === "all" || row.week === week,
  );
  const rows = aggregateStores(periodRows)
    .filter((row) => (row.name + " " + row.storeId).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.commission - a.commission);
  const periodCommission = sum(periodRows, (row) => row.commission);
  const periodDeliveryRevenue = sum(
    periodRows,
    (row) => row.goDeliveryRevenue ?? 0,
  );
  const periodCommercialRevenue = periodCommission + periodDeliveryRevenue;
  const scopedCost =
    week === "all"
      ? riderCostAllocation
      : (riderCostAllocation.byWeek.get(week) ?? {
          scheduledCost: 0,
          allocatedCost: 0,
          idleCost: 0,
        });
  const periodLaborCost = computeLaborCost(quadrants, analysisFrom, analysisTo, {
    mode: laborFlatMode ? "flat" : "real",
    flatRate: laborFlatRate,
    contractedRate: DEFAULT_CONTRACTED_RATE,
    extraRate: DEFAULT_EXTRA_RATE,
  }).totalCost;
  const periodProductivityBonus = productivityBonusFlatMode
    ? prorateMonthlyProductivityBonus(
        productivityBonusMonthly,
        analysisFrom,
        analysisTo,
      )
    : computeProductivityBonus(
        quadrants,
        riderOrderEtas,
        analysisFrom,
        analysisTo,
      ).totalBonusEUR;
  const scopedFixedCost =
    week === "all"
      ? fixedCostForPeriod
      : selectedExpenseCost(expenseMode, monthlyEstimate, fixedExpenses, analysisFrom, analysisTo).net;
  const scopedReferenceExpense = prorateMonthlyTotal(
    monthlyEstimate,
    analysisFrom,
    analysisTo,
  ).net;
  const scopedPersonnelExpense = prorateMonthlyTotal(
    personnelMonthlyCost(fixedExpenses),
    analysisFrom,
    analysisTo,
  ).net;
  const periodOperatingMargin = periodCommercialRevenue - scopedCost.scheduledCost;
  const approximateNetMargin = periodOperatingMargin - scopedFixedCost;
  const chartRows = periodRows;
  const [previous, setPrevious] = useState<{
    orders: number;
    subtotal: number;
    commission: number;
    deliveryFee: number;
    stores: number;
  } | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState("");
  const effectiveCompareFrom = comparisonEnabled
    ? compareFrom
    : shiftIso(analysisFrom, -analysisDays);
  const effectiveCompareTo = comparisonEnabled ? compareTo : analysisFrom;
  useEffect(() => {
    if (!isLiveView || !chartRows.length) {
      setPrevious(null);
      return;
    }
    const controller = new AbortController();
    const query = new URLSearchParams({
      from: effectiveCompareFrom,
      to: effectiveCompareTo,
      cityId: "1",
    });
    setComparisonLoading(true);
    setComparisonError("");
    fetch(`/api/stores/weekly?${query}`, {
      signal: controller.signal,
      headers: apiHeaders(),
    })
      .then(async (response) => {
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `Error HTTP ${response.status}`);
        }
        return response.json() as Promise<{ rows: StoreRow[] }>;
      })
      .then((result) => {
        const storeIds = new Set(result.rows.map((row) => Number(row.storeId)));
        setPrevious({
          orders: sum(result.rows, (row) => Number(row.orders ?? 0)),
          subtotal: sum(result.rows, (row) => Number(row.subtotal ?? 0)),
          commission: sum(result.rows, (row) => Number(row.commission ?? 0)),
          deliveryFee: sum(result.rows, (row) =>
            Number(row.goDeliveryRevenue ?? 0),
          ),
          stores: storeIds.size,
        });
        setComparisonLoading(false);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setPrevious(null);
          setComparisonLoading(false);
          setComparisonError(error instanceof Error ? error.message : "No se pudo cargar la comparación");
        }
      });
    return () => controller.abort();
  }, [analysisFrom, analysisTo, compareFrom, compareTo, comparisonEnabled, effectiveCompareFrom, effectiveCompareTo]);
  const currentCommission = sum(chartRows, (row) => row.commission);
  const currentDeliveryFee = sum(
    chartRows,
    (row) => row.goDeliveryRevenue ?? 0,
  );
  const chartStores = [...chartRows.reduce((grouped, row) => {
    const current = grouped.get(row.storeId);
    if (!current) {
      grouped.set(row.storeId, { ...row });
    } else {
      current.orders += row.orders;
      current.commission += row.commission;
      current.goDeliveryRevenue =
        (current.goDeliveryRevenue ?? 0) + (row.goDeliveryRevenue ?? 0);
    }
    return grouped;
  }, new Map<number, StoreRow>()).values()];
  const topStores = chartStores
    .sort(
      (a, b) =>
        b.commission +
        (b.goDeliveryRevenue ?? 0) -
        (a.commission + (a.goDeliveryRevenue ?? 0)),
    )
    .slice(0, 3);
  const topStoreRevenue = Math.max(
    1,
    ...topStores.map((row) => row.commission + (row.goDeliveryRevenue ?? 0)),
  );
  const change = (current: number, prior?: number) =>
    prior ? ((current - prior) / prior) * 100 : null;
  const comparisonMetrics = [
    { label: "Pedidos", current: sum(periodRows, (row) => row.orders), previous: previous?.orders, format: (value: number) => NUM(value) },
    { label: "Subtotal", current: sum(periodRows, (row) => row.subtotal), previous: previous?.subtotal, format: EUR },
    { label: "Comisiones GO", current: currentCommission, previous: previous?.commission, format: EUR },
    { label: "Envíos GO_RIDERS", current: currentDeliveryFee, previous: previous?.deliveryFee, format: EUR },
    { label: "Ingreso comercial GO", current: currentCommission + currentDeliveryFee, previous: previous ? previous.commission + previous.deliveryFee : undefined, format: EUR },
  ];
  const riderAllocation = (row: StoreRow) => {
    const weeksForRow = row.sourceWeeks ?? [row.week];
    const allocations = weeksForRow
      .map((sourceWeek) => riderCostAllocation.byWeekAndStore.get(`${sourceWeek}|${row.storeId}`))
      .filter((value): value is NonNullable<typeof value> => Boolean(value));
    if (!allocations.length) return undefined;
    return allocations.reduce(
      (total, value) => ({
        cost: total.cost + value.cost,
        riderHours: total.riderHours + value.riderHours,
        orders: total.orders + value.orders,
      }),
      { cost: 0, riderHours: 0, orders: 0 },
    );
  };
  const marginQuality = (row: StoreRow) => {
    if ((row.sourceWeeks ?? [row.week]).some((sourceWeek) => !quadrantWeeks.has(sourceWeek)))
      return "missing-quadrant" as const;
    if (row.go === 0) return "available" as const;
    const allocation = riderAllocation(row);
    if (!allocation || allocation.orders < MIN_STORE_GO_ORDERS_FOR_MARGIN)
      return "insufficient-sample" as const;
    return "available" as const;
  };
  const allocatedRiderCost = (row: StoreRow) => {
    if (marginQuality(row) !== "available") return null;
    return riderAllocation(row)?.cost ?? 0;
  };
  const estimatedMargin = (row: StoreRow) => {
    const allocated = allocatedRiderCost(row);
    return allocated === null
      ? null
      : row.commission + (row.goDeliveryRevenue ?? 0) - allocated;
  };
  const estimatedMarginPct = (row: StoreRow) => {
    const margin = estimatedMargin(row);
    const revenue = row.commission + (row.goDeliveryRevenue ?? 0);
    return margin === null || revenue <= 0 ? null : (margin / revenue) * 100;
  };
  const marginStatus = (row: StoreRow) => {
    const quality = marginQuality(row);
    if (quality === "missing-quadrant") return "Sin cuadrante";
    if (quality === "insufficient-sample")
      return `Muestra insuficiente (<${MIN_STORE_GO_ORDERS_FOR_MARGIN} entregas GO)`;
    return "Estimación por ETA y franja";
  };
  const tableMargins = rows.map(estimatedMargin);
  const tableMarginComplete = tableMargins.every((value) => value !== null);
  const tableMarginTotal = tableMargins.reduce<number>(
    (total, value) => total + (value ?? 0),
    0,
  );
  const tableRevenueTotal = sum(
    rows,
    (row) => row.commission + (row.goDeliveryRevenue ?? 0),
  );
  return (
    <>
      <Notice>
        <b>{isLiveView ? "MySQL real:" : "Histórico agregado:"}</b>
        {isLiveView
          ? " comisión calculada mediante "
          : " comisión pendiente de contrastar con "}
        <code>store.rateId → rate.id</code>.
        {isLiveView
          ? " La comisión cruza origen del pedido y modalidad de entrega con la tarifa real; el envío se mantiene separado."
          : " El delivery fee agregado no se atribuye artificialmente a GO."}
        {isLiveView &&
          " Se aplica la tarifa actualmente vinculada a la tienda porque el pedido no conserva un snapshot histórico de rate."}
      </Notice>
      <Panel className="period-explorer">
        <div className="toolbar">
          <label>
            Explorar{" "}
            <select
              value={week}
              onChange={(event) => setWeek(event.target.value)}
            >
              <option value="all">Todo el rango ({from} → {to})</option>
              {visibleWeeks.map((value) => (
                <option key={value} value={value}>
                  Semana {value} → {shiftIso(value, 7)}
                </option>
              ))}
            </select>
          </label>
          <div
            className="segment-control"
            aria-label="Comparación de restaurantes"
          >
            <button
              className={!comparisonEnabled ? "active" : ""}
              onClick={() => setComparisonEnabled(false)}
            >
              Período anterior
            </button>
            <button
              className={comparisonEnabled ? "active" : ""}
              onClick={() => {
                setCompareFrom(shiftIso(analysisFrom, -analysisDays));
                setCompareTo(analysisFrom);
                setComparisonEnabled(true);
              }}
            >
              Elegir comparación
            </button>
          </div>
          {comparisonEnabled && (
            <>
              <label>
                Semana comparativa{" "}
                <select
                  value={
                    visibleWeeks.some(
                      (value) =>
                        value === compareFrom && shiftIso(value, 7) === compareTo,
                    )
                      ? compareFrom
                      : "custom"
                  }
                  onChange={(event) => {
                    if (event.target.value === "custom") return;
                    setCompareFrom(event.target.value);
                    setCompareTo(shiftIso(event.target.value, 7));
                  }}
                >
                  <option value="custom">Otro rango o mes</option>
                  {visibleWeeks.map((value) => (
                    <option key={value} value={value}>
                      Semana {value} → {shiftIso(value, 7)}
                    </option>
                  ))}
                </select>
              </label>
              <DateRangePicker
                from={compareFrom}
                to={compareTo}
                label="Otro rango o mes"
                onApply={(nextFrom, nextTo) => {
                  setCompareFrom(nextFrom);
                  setCompareTo(nextTo);
                }}
              />
            </>
          )}
          <span className="comparison-primary-range">
            Analizando: {analysisFrom} → {analysisTo}
          </span>
        </div>
      </Panel>
      <Panel className="store-comparison-panel">
        <div className="store-comparison-head">
          <div>
            <h2>Comparación de períodos</h2>
            <span>{analysisFrom} → {analysisTo} frente a {effectiveCompareFrom} → {effectiveCompareTo}</span>
          </div>
          {previous && <b>{previous.stores} tiendas en el período comparativo</b>}
        </div>
        {comparisonLoading ? (
          <div className="comparison-state">Cargando comparación…</div>
        ) : comparisonError ? (
          <div className="comparison-state error">No se pudo cargar: {comparisonError}</div>
        ) : previous ? (
          <div className="store-comparison-grid">
            <div className="comparison-grid-head"><span>Métrica</span><b>Período principal</b><b>Comparación</b><b>Variación</b></div>
            {comparisonMetrics.map((metric) => {
              const delta = change(metric.current, metric.previous);
              return <div key={metric.label} className="comparison-grid-row">
                <span>{metric.label}</span>
                <b>{metric.format(metric.current)}</b>
                <b>{metric.previous === undefined ? "—" : metric.format(metric.previous)}</b>
                <strong className={delta !== null && delta < 0 ? "down" : "up"}>
                  {delta === null ? "—" : `${delta >= 0 ? "+" : "−"}${NUM(Math.abs(delta), 1)} %`}
                </strong>
              </div>;
            })}
          </div>
        ) : (
          <div className="comparison-state">El período comparativo no contiene datos.</div>
        )}
      </Panel>
      {isLiveView && scopedCost.scheduledCost > 0 && (
        <div className="cost-allocation-block">
          <div className="cost-allocation-heading">
            <h2>Rentabilidad estimada del período</h2>
          </div>
          <div className="cost-allocation-summary executive-net-summary">
            <span>
              <MetricHelpLabel
                label="Comisiones GO"
                help="Comisión reconocida para GO en todos los pedidos del período, aplicando la tarifa correspondiente a su origen y modalidad."
              />
              <b>{EUR(periodCommission)}</b>
            </span>
            <span>
              <MetricHelpLabel
                label="Ingresos envío GO_RIDERS"
                help="Delivery fees reconocidos como ingreso de GO cuando reparte GO_RIDERS. Se excluyen los envíos de incidencias responsabilidad de GO."
              />
              <b>{EUR(periodDeliveryRevenue)}</b>
            </span>
            <span>
              <MetricHelpLabel
                label="Coste laboral riders"
                help="Mismo modo que Flota: horas reales (contratadas+SS y extras sin SS) o coste plano; más plus de productividad real (ped.>11×0,40 €) o fijo mensual si está marcado. FOOD se imputa a franjas; Amazon/call/plus quedan como idle."
              />
              <b className="cost-value">− {EUR(scopedCost.scheduledCost)}</b>
              <em>
                {laborFlatMode
                  ? `Plano ${EUR(laborFlatRate)}/h`
                  : "Real (ctr+SS + extras)"}{" "}
                {EUR(periodLaborCost)}
                {productivityBonusFlatMode
                  ? ` + plus fijo ${EUR(productivityBonusMonthly)}/mes → ${EUR(periodProductivityBonus)}`
                  : ` + plus real (>${PRODUCTIVITY_BONUS_THRESHOLD}×${EUR(PRODUCTIVITY_BONUS_PER_ORDER)}) ${EUR(periodProductivityBonus)}`}
                {" · "}
                {EUR(scopedCost.allocatedCost)} imputado + {EUR(scopedCost.idleCost)} idle
              </em>
            </span>
            <span>
              <MetricHelpLabel
                label="Gastos globales fijos"
                help={expenseMode === "historical-average"
                  ? `Estimación basada en ${EUR(monthlyEstimate)} al mes de gastos reales más ${EUR(personnelMonthlyCost(fixedExpenses))} de personal fijo configurado. Se prorratea por los días del período; los riders se descuentan aparte mediante sus horas FOOD.`
                  : "Coste neto de los conceptos activos configurados, prorrateado día a día según los días reales de cada mes y sus fechas de vigencia. El IVA deducible permanece separado."}
              />
              <b className="cost-value">− {EUR(scopedFixedCost)}</b>
              <em>
                {expenseMode === "historical-average"
                  ? `${EUR(scopedReferenceExpense)} gastos reales + ${EUR(scopedPersonnelExpense)} personal fijo`
                  : "Detalle configurable activo"}
              </em>
            </span>
            <span
              className={`allocation-margin net ${approximateNetMargin < 0 ? "negative" : ""}`}
            >
              <MetricHelpLabel
                label="Margen neto aproximado"
                help="Comisiones + envío GO_RIDERS − coste laboral riders (horas según modo Flota + plus real o fijo) − gastos globales fijos."
              />
              <b>{EUR(approximateNetMargin)}</b>
              <em>{EUR(periodCommission)} + {EUR(periodDeliveryRevenue)} − {EUR(scopedCost.scheduledCost)} − {EUR(scopedFixedCost)}</em>
            </span>
            <small>
              Período: {analysisFrom} → {analysisTo} (fecha final excluida) · Gastos fijos:{" "}
              {expenseMode === "historical-average"
                ? "referencia real + personal fijo"
                : "detalle configurable"}
              {" · "}
              Horas: {laborFlatMode ? `plano ${EUR(laborFlatRate)}/h` : "real ctr+SS + extras"}
              {" · "}
              Plus:{" "}
              {productivityBonusFlatMode
                ? `fijo ${EUR(productivityBonusMonthly)}/mes`
                : `real ped.>${PRODUCTIVITY_BONUS_THRESHOLD}×${EUR(PRODUCTIVITY_BONUS_PER_ORDER)}`}
              . Fórmula: comisiones + envío GO − coste laboral (horas+plus) − gastos fijos.
            </small>
          </div>
        </div>
      )}
      <div className="store-insights">
        <Panel title="Top 3 · ingreso comercial GO" className="store-top-panel">
          <p className="insight-caption">
            Comisión + delivery fee GO · {analysisFrom} → {analysisTo}
          </p>
          <div className="store-top-list">
            {topStores.map((row, index) => {
              const revenue = row.commission + (row.goDeliveryRevenue ?? 0);
              return (
                <div className="store-top-row" key={row.storeId}>
                  <span className={`store-rank rank-${index + 1}`}>
                    {index + 1}
                  </span>
                  <div className="store-top-name">
                    <b>{row.name}</b>
                    <small>{row.orders} pedidos</small>
                  </div>
                  <div className="store-top-bar">
                    <i
                      style={{ width: `${(revenue / topStoreRevenue) * 100}%` }}
                    />
                  </div>
                  <strong>{EUR(revenue)}</strong>
                </div>
              );
            })}
          </div>
        </Panel>
        {[
          {
            label: "Comisión",
            current: currentCommission,
            previous: previous?.commission,
            tone: "violet",
          },
          {
            label: "Delivery fee GO",
            current: currentDeliveryFee,
            previous: previous?.deliveryFee,
            tone: "teal",
          },
        ].map((metric) => {
          const delta = change(metric.current, metric.previous);
          const maximum = Math.max(metric.current, metric.previous ?? 0, 1);
          return (
            <Panel key={metric.label} className={`store-trend ${metric.tone}`}>
              <div className="kpi-label">
                <span className="trend-label">{metric.label}</span>
                <InfoTip text={helpFor(metric.label)} />
              </div>
              <strong>{EUR(metric.current)}</strong>
              <div
                className={`trend-delta ${delta !== null && delta < 0 ? "down" : "up"}`}
              >
                {delta === null
                  ? "Sin período comparativo"
                  : `${delta >= 0 ? "↑" : "↓"} ${NUM(Math.abs(delta), 1)} %`}
                <small>
                  {comparisonEnabled
                    ? ` frente a ${compareFrom} → ${compareTo}`
                    : week === "all"
                      ? " frente al período anterior equivalente"
                      : " frente a la semana anterior"}
                </small>
              </div>
              <div className="trend-bars">
                <div>
                  <i
                    style={{
                      height: `${((metric.previous ?? 0) / maximum) * 100}%`,
                    }}
                  />
                  <span>Anterior</span>
                </div>
                <div>
                  <i
                    style={{ height: `${(metric.current / maximum) * 100}%` }}
                  />
                  <span>Actual</span>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
      <Kpis
        x={[
          [
            "Pedidos completados",
            NUM(
              isLiveView
                ? fleet.orders.filter((order) =>
                    isInRange(order[0], analysisFrom, analysisTo),
                  ).length
                : sum(periodRows, (row) => row.orders),
            ),
            isLiveView
              ? "Pedidos únicos; no suma duplicados multi-restaurante"
              : undefined,
          ],
          [
            "Subtotal productos",
            EUR(sum(periodRows, (row) => row.subtotal)),
            "No es ingreso íntegro GO",
          ],
          [
            "Comisión histórica",
            EUR(sum(periodRows, (row) => row.commission)),
            isLiveView ? "Tarifa real según modalidad" : "Tarifa sin verificar",
          ],
          [
            "Delivery fee GO",
            isLiveView
              ? EUR(sum(periodRows, (row) => row.goDeliveryRevenue ?? 0))
              : "—",
            isLiveView
              ? "Pedidos GO_RIDERS sin incidencia GO"
              : "Requiere pedidos individuales",
          ],
        ]}
      />
      <Panel className="store-table-controls">
        <div className="toolbar">
          <label className="search">
            <Search size={16} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar restaurante por nombre o ID"
            />
          </label>
          <button
            className="btn"
            onClick={() =>
              csv(
                "restaurantes.csv",
                [
                  "semana", "id", "nombre", "pedidos_totales", "subtotal_total",
                  "comision_total", "comision_go_riders", "comision_store_riders",
                  "comision_pickup", "delivery_fee_go", "ingreso_comercial_go",
                  "pedidos_go_riders", "pedidos_store_riders", "pedidos_pickup",
                  "coste_riders_imputado_bruto", "horas_equivalentes_brutas",
                  "margen_operativo_estimado", "margen_sobre_ingreso_go_pct",
                  "estado_rentabilidad", "tipo_tarifa", "tarifa_entra_go_reparte_go",
                  "tarifa_tienda_reparte_go", "tarifa_entra_go_reparte_tienda",
                  "tarifa_entra_go_pickup", "entra_go_go_pedidos", "entra_go_go_subtotal",
                  "entra_go_go_comision", "tienda_go_pedidos", "tienda_go_subtotal",
                  "tienda_go_comision", "entra_go_store_pedidos", "entra_go_store_subtotal",
                  "entra_go_store_comision", "entra_go_pickup_pedidos",
                  "entra_go_pickup_subtotal", "entra_go_pickup_comision",
                  "tienda_store_pedidos", "tienda_store_subtotal", "tienda_store_comision",
                  "tienda_pickup_pedidos", "tienda_pickup_subtotal", "tienda_pickup_comision",
                ],
                rows.map((r) => [
                  r.week,
                  r.storeId,
                  r.name,
                  r.orders,
                  r.subtotal,
                  r.commission,
                  r.commissionGo ?? 0,
                  r.commissionStore ?? 0,
                  r.commissionPickup ?? 0,
                  r.goDeliveryRevenue ?? 0,
                  r.commission + (r.goDeliveryRevenue ?? 0),
                  r.go,
                  r.store,
                  r.pickup,
                  riderAllocation(r)?.cost ?? "",
                  riderAllocation(r)?.riderHours ?? "",
                  estimatedMargin(r) ?? "",
                  estimatedMarginPct(r) ?? "",
                  marginStatus(r),
                  r.storeFeeType ?? "",
                  r.managementRate ?? "",
                  r.deliveryGoRate ?? "",
                  r.deliveryStoreRate ?? "",
                  r.pickupRate ?? "",
                  r.appGoOrders ?? 0,
                  r.appGoSubtotal ?? 0,
                  r.appGoCommission ?? 0,
                  r.enteredGoOrders ?? 0,
                  r.enteredGoSubtotal ?? 0,
                  r.enteredGoCommission ?? 0,
                  r.appStoreOrders ?? 0,
                  r.appStoreSubtotal ?? 0,
                  r.appStoreCommission ?? 0,
                  r.appPickupOrders ?? 0,
                  r.appPickupSubtotal ?? 0,
                  r.appPickupCommission ?? 0,
                  r.enteredStoreOrders ?? 0,
                  r.enteredStoreSubtotal ?? 0,
                  r.enteredStoreCommission ?? 0,
                  r.enteredPickupOrders ?? 0,
                  r.enteredPickupSubtotal ?? 0,
                  r.enteredPickupCommission ?? 0,
                ]),
              )
            }
          >
            <Download size={16} /> Exportar CSV
          </button>
        </div>
      </Panel>
      <Panel title="Tiendas en el período" className="tablepanel">
        <p className="muted">
          Pulsa una fila para desplegar la trazabilidad disponible.
        </p>
        <div className="tablewrap">
          <table className="store-period-table">
            <thead>
              <tr>
                <th>Tienda</th>
                <th>Pedidos</th>
                <th>Subtotal</th>
                <th>Comisión</th>
                <th>Envío GO</th>
                <th>Margen</th>
                <th title="Margen operativo estimado dividido entre ingreso comercial GO">
                  % margen GO
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const k = r.week + "-" + r.storeId;
                return (
                  <React.Fragment key={k}>
                    <tr
                      className="clickable"
                      onClick={() => setOpen(open === k ? "" : k)}
                    >
                      <td>
                        <b>
                          {open === k ? "▾" : "▸"} {r.name}
                        </b>
                        <small>
                          ID {r.storeId} · {analysisFrom} → {analysisTo}
                        </small>
                      </td>
                      <td>{r.orders}</td>
                      <td>{EUR(r.subtotal)}</td>
                      <td className="accent">{EUR(r.commission)}</td>
                      <td>
                        {isLiveView && r.goDeliveryRevenue !== undefined ? (
                          EUR(r.goDeliveryRevenue)
                        ) : (
                          <span className="pending">Pendiente</span>
                        )}
                      </td>
                      <td>
                        {estimatedMargin(r) === null ? (
                          <span
                            className="pending"
                            title={marginStatus(r)}
                          >
                            {marginQuality(r) === "insufficient-sample"
                              ? "Muestra insuficiente"
                              : "Sin coste semanal"}
                          </span>
                        ) : (
                          <>
                            <b>{EUR(estimatedMargin(r)!)}</b>
                            <small>Estimado</small>
                          </>
                        )}
                      </td>
                      <td>
                        {estimatedMarginPct(r) === null ? (
                          <span className="pending" title={marginStatus(r)}>
                            —
                          </span>
                        ) : (
                          <b>{NUM(estimatedMarginPct(r)!, 1)} %</b>
                        )}
                      </td>
                    </tr>
                    {open === k && (
                      <tr className="detail">
                        <td colSpan={7}>
                          <div className="commission-reconciliation">
                            <div>
                              <span>Comisión total</span>
                              <strong>{EUR(r.commission)}</strong>
                            </div>
                            <i>=</i>
                            <div>
                              <span>GO reparte</span>
                              <b>{EUR(r.commissionGo ?? 0)}</b>
                            </div>
                            <i>+</i>
                            <div>
                              <span>Reparte la tienda</span>
                              <b>{EUR(r.commissionStore ?? 0)}</b>
                            </div>
                            <i>+</i>
                            <div>
                              <span>Recoge el cliente</span>
                              <b>{EUR(r.commissionPickup ?? 0)}</b>
                            </div>
                          </div>
                          {allocatedRiderCost(r) !== null && (
                            <div className="margin-reconciliation">
                              <div className="margin-metric">
                                <MetricHelpLabel
                                  label="Ingreso comercial GO"
                                  help="Comisión del restaurante más el delivery fee reconocido para GO. No es el subtotal vendido, no demuestra el dinero ya cobrado y no descuenta costes."
                                />
                                <b>
                                  {EUR(
                                    r.commission + (r.goDeliveryRevenue ?? 0),
                                  )}
                                </b>
                              </div>
                              <i>−</i>
                              <div className="margin-metric">
                                <MetricHelpLabel
                                  label="Coste riders imputado"
                                  help="Participación del restaurante en el coste de riders de cada franja ETA: coste de la franja multiplicado por sus pedidos GO_RIDERS y dividido entre todos los pedidos GO de esa franja. Las horas son equivalentes compartidas, no dedicación exclusiva."
                                />
                                <b>{EUR(allocatedRiderCost(r)!)}</b>
                                <small>
                                  {NUM(riderAllocation(r)?.riderHours ?? 0, 2)} h
                                  equivalentes · ETA por franja
                                </small>
                              </div>
                              <i>=</i>
                              <div className="margin-metric">
                                <MetricHelpLabel
                                  label="Margen operativo estimado"
                                  help="Ingreso comercial GO del restaurante menos su coste de riders imputado. No descuenta capacidad ociosa general, gastos fijos, impuestos ni otros costes corporativos; por eso no es beneficio neto."
                                />
                                <strong>{EUR(estimatedMargin(r)!)}</strong>
                              </div>
                            </div>
                          )}
                          <div className="mode-cards">
                            <div className="mode-card go">
                              <header>
                                <b>GO_RIDERS</b>
                                <span>{r.go} pedidos</span>
                              </header>
                              <OrderOriginBreakdown row={r} mode="GO" />
                              <div className="mode-fee-total">
                                Delivery fee GO
                                <b>{EUR(r.goDeliveryRevenue ?? 0)}</b>
                              </div>
                            </div>
                            <div className="mode-card store">
                              <header>
                                <b>STORE_RIDERS</b>
                                <span>{r.store} pedidos</span>
                              </header>
                              <OrderOriginBreakdown row={r} mode="STORE" />
                              <div className="mode-fee-total">
                                Delivery fee tienda
                                <b>{EUR(r.storeDeliveryFee ?? 0)}</b>
                              </div>
                            </div>
                            <div className="mode-card pickup">
                              <header>
                                <b>PICKUP_IN_STORE</b>
                                <span>{r.pickup} pedidos</span>
                              </header>
                              <OrderOriginBreakdown row={r} mode="PICKUP" />
                              <div className="mode-fee-total">
                                Delivery fee GO <b>0,00 €</b>
                              </div>
                            </div>
                          </div>
                          <p className="detail-note">
                            Primero se distingue si el pedido entró por GO o lo
                            introdujo la tienda; después se aplica la tarifa de
                            su modalidad. Comisión y delivery fee permanecen
                            separados.
                          </p>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td><b>Total del período</b><small>{rows.length} tiendas</small></td>
                <td><b>{NUM(sum(rows, (row) => row.orders))}</b></td>
                <td><b>{EUR(sum(rows, (row) => row.subtotal))}</b></td>
                <td><b>{EUR(sum(rows, (row) => row.commission))}</b></td>
                <td><b>{EUR(sum(rows, (row) => row.goDeliveryRevenue ?? 0))}</b></td>
                <td>{tableMarginComplete ? <b>{EUR(tableMarginTotal)}</b> : <span className="pending">Parcial</span>}</td>
                <td>{tableMarginComplete && tableRevenueTotal > 0 ? <b>{NUM((tableMarginTotal / tableRevenueTotal) * 100, 1)} %</b> : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
    </>
  );
}
function Fleet({
  from,
  to,
  hourBasis,
  setHourBasis,
  quadrants,
  riderCostAllocation,
  fixedExpenses,
  fixedCostForPeriod,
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
  riderOrderEtas,
}: {
  from: string;
  to: string;
  hourBasis: "created" | "eta";
  setHourBasis: (value: "created" | "eta") => void;
  quadrants: Quadrant[];
  riderCostAllocation: CostAllocationResult;
  fixedExpenses: FixedExpense[];
  fixedCostForPeriod: number;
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
  riderOrderEtas: RiderOrderEtaRow[];
}) {
  const [weeks, setWeeks] = useState([37, 38, 39]),
    [dow, setDow] = useState("all"),
    [metric, setMetric] = useState<"orders" | "rate">("orders"),
    [heatMetric, setHeatMetric] = useState<"demand" | "coverage" | "load">(
      "load",
    ),
    [selectedHeat, setSelectedHeat] = useState({ day: 0, hour: 14 }),
    [ascending, setAscending] = useState(false),
    [primaryWeek, setPrimaryWeek] = useState("all"),
    [comparisonEnabled, setComparisonEnabled] = useState(false),
    [compareFrom, setCompareFrom] = useState(shiftIso(from, -7)),
    [compareTo, setCompareTo] = useState(from),
    [exportingReport, setExportingReport] = useState(false);
  const staffingWeekSummary = NOVEMBER_STAFFING.map(staffingSummary).reduce(
    (total, row) => ({
      orders: total.orders + row.orders,
      hours: total.hours + row.scheduledHours,
      extraHours: total.extraHours + row.extraHours,
      cost: total.cost + row.cost,
    }),
    { orders: 0, hours: 0, extraHours: 0, cost: 0 },
  );
  const availableWeeks = [
    ...new Set(
      quadrants
        .filter(
          (quadrant) =>
            quadrant.weekStart < to && quadrant.weekEndExclusive > from,
        )
        .map((quadrant) => quadrant.weekStart),
    ),
  ].sort();
  const analysisFrom =
    primaryWeek === "all" ? from : primaryWeek > from ? primaryWeek : from;
  const analysisTo =
    primaryWeek === "all"
      ? to
      : shiftIso(primaryWeek, 7) < to
        ? shiftIso(primaryWeek, 7)
        : to;
  useEffect(() => {
    if (comparisonEnabled) return;
    const days = Math.max(
      1,
      Math.round(
        (Date.parse(`${analysisTo}T12:00:00Z`) -
          Date.parse(`${analysisFrom}T12:00:00Z`)) /
          864e5,
      ),
    );
    setCompareFrom(shiftIso(analysisFrom, -days));
    setCompareTo(analysisFrom);
  }, [analysisFrom, analysisTo, comparisonEnabled]);
  const comparisonState = useLiveData(
    isLiveView && comparisonEnabled,
    "",
    compareFrom,
    compareTo,
    hourBasis,
  );
  const fleetOrderPool = isLiveView
    ? (fleet.goOrders ?? fleet.orders)
    : fleet.orders;
  const toggle = (w: number) =>
      setWeeks((v) => (v.includes(w) ? v.filter((x) => x !== w) : [...v, w])),
    orders = fleetOrderPool.filter(
      (x) =>
        isInRange(x[0], analysisFrom, analysisTo) &&
        (isLiveView || weeks.includes(fleetWeek(x[0]))) &&
        (dow === "all" || day(x[0]) === +dow),
    ),
    source = fleet.riders.filter(
      (x) =>
        isLiveView
          ? !x.weekStart ||
            (x.weekStart < analysisTo &&
              shiftIso(x.weekStart, 7) > analysisFrom)
          : weeks.includes(x.week) &&
            weekInRange(START[x.week], analysisFrom, analysisTo),
    );
  const riders = useMemo(() => {
    const o: Record<
      string,
      {
        name: string;
        orders: number;
        food: number;
        amazon: number;
        call: number;
      }
    > = {};
    source.forEach((x) => {
      const r =
        o[x.name] ??
        (o[x.name] = {
          name: x.name,
          orders: 0,
          food: 0,
          amazon: 0,
          call: 0,
        });
      r.orders += x.orders;
      r.food += x.food;
      r.amazon += x.amazon;
      r.call += x.call ?? 0;
    });
    return Object.values(o).map((x) => ({
      ...x,
      rate: x.food ? x.orders / x.food : null,
    }));
  }, [source]);
  const hourly = Array(24).fill(0);
  orders.forEach((x) => hourly[x[1]]++);
  const capacityHours = [...Array.from({ length: 15 }, (_, i) => i + 9), 0, 1],
    goHeat = Array.from({ length: 7 }, () =>
      Array(capacityHours.length).fill(0),
    ) as number[][],
    coverageHeat = Array.from({ length: 7 }, () =>
      Array(capacityHours.length).fill(0),
    ) as number[][],
    coverageNames = Array.from({ length: 7 }, () =>
      Array.from({ length: capacityHours.length }, () => new Set<string>()),
    ),
    otherActivityNames = Array.from({ length: 7 }, () =>
      Array.from({ length: capacityHours.length }, () => new Set<string>()),
    ),
    observedDays = Array(7).fill(0) as number[];
  (fleet.etaGoOrders ?? fleet.goOrders ?? fleet.orders)
    .filter((order) => isInRange(order[0], analysisFrom, analysisTo))
    .forEach((order) => {
      const column = capacityHours.indexOf(order[1]);
      if (column >= 0) goHeat[day(order[0])][column]++;
    });
  for (
    let date = analysisFrom;
    date < analysisTo;
    date = shiftIso(date, 1)
  ) {
    const weekday = day(date);
    observedDays[weekday]++;
    for (let column = 0; column < capacityHours.length; column++) {
      const hour = capacityHours[column];
      const slotStart = Date.parse(
        `${date}T${String(hour).padStart(2, "0")}:00:00Z`,
      );
      const slotEnd = slotStart + 3600e3;
      for (const quadrant of quadrants) {
        for (const shift of quadrant.shifts) {
          const shiftStart = Date.parse(`${shift.date}T${shift.start}:00Z`);
          const shiftEnd = Date.parse(`${shift.endDate}T${shift.end}:00Z`);
          const overlap = Math.max(
            0,
            Math.min(slotEnd, shiftEnd) - Math.max(slotStart, shiftStart),
          );
          if (!overlap) continue;
          if (shift.activity === "FOOD") {
            coverageHeat[weekday][column] += overlap / 3600e3;
            coverageNames[weekday][column].add(shift.riderName);
          } else {
            otherActivityNames[weekday][column].add(
              `${shift.activity}: ${shift.riderName}`,
            );
          }
        }
      }
    }
  }
  const demandAverage = goHeat.map((row, weekday) =>
      row.map((orders) => orders / Math.max(1, observedDays[weekday])),
    ),
    coverageAverage = coverageHeat.map((row, weekday) =>
      row.map((hours) => hours / Math.max(1, observedDays[weekday])),
    ),
    loadHeat = goHeat.map((row, weekday) =>
      row.map((orders, column) => {
        const hours = coverageHeat[weekday][column];
        return hours ? orders / hours : null;
      }),
    ),
    selectedCapacityColumn = capacityHours.indexOf(selectedHeat.hour),
    selectedOrders = goHeat[selectedHeat.day]?.[selectedCapacityColumn] ?? 0,
    selectedCoverage =
      coverageHeat[selectedHeat.day]?.[selectedCapacityColumn] ?? 0,
    selectedRiders = [
      ...(coverageNames[selectedHeat.day]?.[selectedCapacityColumn] ?? []),
    ].sort(),
    selectedOtherActivities = [
      ...(otherActivityNames[selectedHeat.day]?.[selectedCapacityColumn] ?? []),
    ].sort();
  type CapacityInsight = {
    day: number;
    hour: number;
    orders: number;
    coverage: number;
    load: number | null;
    observed: number;
    gapHours: number;
  };
  const capacityInsights: CapacityInsight[] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    for (let column = 0; column < capacityHours.length; column++) {
      const orders = goHeat[weekday][column];
      const coverage = coverageHeat[weekday][column];
      if (!orders && !coverage) continue;
      const load = coverage ? orders / coverage : null;
      capacityInsights.push({
        day: weekday,
        hour: capacityHours[column],
        orders,
        coverage,
        load,
        observed: observedDays[weekday],
        gapHours:
          coverage - Math.max(orders / 3.5, observedDays[weekday]),
      });
    }
  }
  const lowUtilization = capacityInsights
      .filter((slot) => slot.load !== null && slot.load < 2.5 && slot.orders > 0)
      .sort((a, b) => b.gapHours - a.gapHours),
    highPressure = capacityInsights
      .filter((slot) => slot.load !== null && slot.load > 4.5)
      .sort((a, b) => b.load! - a.load!),
    uncovered = capacityInsights
      .filter((slot) => slot.load === null && slot.orders > 0)
      .sort((a, b) => b.orders - a.orders),
    balanced = capacityInsights.filter(
      (slot) => slot.load !== null && slot.load >= 3.5 && slot.load <= 4.5,
    ),
    reviewableHours = sum(lowUtilization, (slot) => Math.max(0, slot.gapHours)),
    theoreticalReviewableHours = sum(lowUtilization, (slot) =>
      Math.max(0, slot.coverage - slot.orders / 4),
    ),
    theoreticalReinforcement = sum(highPressure, (slot) =>
      Math.max(0, -slot.gapHours),
    );
  const selectedLoad = selectedCoverage
      ? selectedOrders / selectedCoverage
      : null,
    selectedReading =
      selectedLoad === null
        ? selectedOrders
          ? "Hay pedidos pero no cobertura FOOD registrada. Revisa que el cuadrante esté completo o que esos pedidos caigan realmente en esta franja ETA."
          : "No hay demanda ni cobertura registrada en esta franja."
        : selectedLoad < 2.5
          ? "Baja utilización. Si se repite varias semanas, revisa solapes o entradas demasiado tempranas; no retires cobertura usando una sola observación."
          : selectedLoad < 3.5
            ? "Utilización moderada. La franja admite ajuste, pero conviene contrastar variabilidad, esperas y distancia."
            : selectedLoad <= 4.5
              ? "Franja equilibrada respecto a la referencia de 4 pedidos por hora-rider."
              : "Presión elevada. Revisa retrasos e incidencias y valora escalonar o reforzar si el patrón es recurrente.";
  const foodHoursInRange = (rangeFrom: string, rangeTo: string) =>
    quadrantFoodHoursInRange(quadrants, rangeFrom, rangeTo);
  const laborOptions = {
    mode: (laborFlatMode ? "flat" : "real") as LaborCostMode,
    flatRate: laborFlatRate,
    contractedRate: DEFAULT_CONTRACTED_RATE,
    extraRate: DEFAULT_EXTRA_RATE,
  };
  const laborCost = computeLaborCost(
    quadrants,
    analysisFrom,
    analysisTo,
    laborOptions,
  );
  const productivityBonus = computeProductivityBonus(
    quadrants,
    riderOrderEtas,
    analysisFrom,
    analysisTo,
  );
  const laborCostByRider = new Map(
    laborCost.riders.map((row) => [normalizeName(row.rider), row]),
  );
  const riderLaborCost = (riderName: string, foodHours: number, auxHours: number) => {
    const row = laborCostByRider.get(normalizeName(riderName));
    if (row) return row.totalCost;
    const hours = foodHours + auxHours;
    if (laborFlatMode) return hours * laborFlatRate;
    return hours * laborCost.blendedRate;
  };
  const effectiveRate =
    laborCost.blendedRate > 0
      ? laborCost.blendedRate
      : laborFlatMode
        ? laborFlatRate
        : DEFAULT_CONTRACTED_RATE;
  const food = isLiveView
      ? foodHoursInRange(analysisFrom, analysisTo)
      : sum(source, (x) => x.food),
    amazon = isLiveView
      ? computeLaborCost(quadrants, analysisFrom, analysisTo, {
          ...laborOptions,
          activities: ["AMAZON"],
        }).totalHours
      : sum(source, (x) => x.amazon),
    call = isLiveView
      ? computeLaborCost(quadrants, analysisFrom, analysisTo, {
          ...laborOptions,
          activities: ["CALL_CENTER"],
        }).totalHours
      : sum(source, (x) => x.call ?? 0),
    totalLaborHours = isLiveView
      ? laborCost.totalHours
      : food + amazon + call,
    baseLaborCost = isLiveView
      ? laborCost.totalCost
      : totalLaborHours * effectiveRate,
    fleetBonusReal = isLiveView ? productivityBonus.totalBonusEUR : 0,
    fleetBonusFixed = prorateMonthlyProductivityBonus(
      productivityBonusMonthly,
      analysisFrom,
      analysisTo,
    ),
    // Real = cálculo por turno (0 si no hay ETA); fijo = media mensual solo con el check.
    fleetBonus = productivityBonusFlatMode ? fleetBonusFixed : fleetBonusReal,
    fleetCost = baseLaborCost + fleetBonus,
    riderOrders = sum(source, (x) => x.orders),
    hasQuadrant = totalLaborHours > 0 || food + amazon + call > 0,
    ranked = [...riders].sort((a, b) => {
      const av = metric === "orders" ? a.orders : (a.rate ?? -1),
        bv = metric === "orders" ? b.orders : (b.rate ?? -1);
      return ascending ? av - bv : bv - av;
    }),
    visualRiders = [...riders]
      .filter((rider) => rider.rate !== null)
      .sort((a, b) => b.rate! - a.rate!)
      .slice(0, 8),
    maxRiderRate = Math.max(1, ...visualRiders.map((rider) => rider.rate!)),
    averageRiderRate = visualRiders.length
      ? sum(visualRiders, (rider) => rider.rate!) / visualRiders.length
      : 0,
    mostEfficient = [...visualRiders]
      .filter((rider) => rider.orders > 0)
      .sort((a, b) => {
        const aCost = riderLaborCost(a.name, a.food, a.amazon + (a.call ?? 0));
        const bCost = riderLaborCost(b.name, b.food, b.amazon + (b.call ?? 0));
        return aCost / a.orders - bCost / b.orders;
      })[0];
  const primaryOrders = fleetOrderPool.filter((order) =>
      isInRange(order[0], analysisFrom, analysisTo),
    ).length,
    comparisonOrders = sum(
      comparisonState.data?.goHours ?? [],
      (row) => row.orders,
    ),
    comparisonHours = foodHoursInRange(compareFrom, compareTo),
    comparisonRanges = [
      {
        key: "primary",
        label: "Período principal",
        from: analysisFrom,
        to: analysisTo,
        orders: primaryOrders,
        hours: food,
      },
      ...(comparisonEnabled
        ? [
            {
              key: "comparison",
              label: "Período comparativo",
              from: compareFrom,
              to: compareTo,
              orders: comparisonOrders,
              hours: comparisonHours,
            },
          ]
        : []),
    ];
  const capacityValues =
      heatMetric === "demand"
        ? demandAverage
        : heatMetric === "coverage"
          ? coverageAverage
          : loadHeat,
    capacityMax = Math.max(
      1,
      ...capacityValues.flat().map((value) => value ?? 0),
    ),
    capacityColor = (value: number | null) => {
      if (value === null) return "#f2f3f7";
      if (heatMetric !== "load")
        return `rgba(${heatMetric === "demand" ? "99,91,255" : "32,155,184"},${0.08 + (0.82 * value) / capacityMax})`;
      if (value < 2.5) return "rgba(224,82,82,.22)";
      if (value < 3.5) return "rgba(232,165,56,.28)";
      if (value <= 4.5) return "rgba(52,181,132,.30)";
      return "rgba(120,82,210,.32)";
    };
  const exportAnalysisReport = async () => {
    setExportingReport(true);
    try {
      const { default: writeXlsxFile } = await import(
        "write-excel-file/browser"
      );
      type ExcelValue = string | number | boolean | Date;
      const header = (value: string) => ({
        value,
        fontWeight: "bold" as const,
        backgroundColor: "#EDEBFF",
        textColor: "#272453",
      });
      const table = (columns: string[], rows: ExcelValue[][]) => [
        columns.map(header),
        ...rows.map((row) => row.map((value) => ({ value }))),
      ];
      const periodStores = stores.filter((row) =>
        weekInRange(row.week, analysisFrom, analysisTo),
      );
      const commercialRevenue = sum(
        periodStores,
        (row) => row.commission + (row.goDeliveryRevenue ?? 0),
      );
      const reportFleetCost = fleetCost;
      const operatingMargin = commercialRevenue - reportFleetCost;
      const reportFixedCost = selectedExpenseCost(
        expenseMode, monthlyEstimate, fixedExpenses, analysisFrom, analysisTo,
      ).net;
      const netMargin = operatingMargin - reportFixedCost;
      const reportGeneratedAt = new Date().toISOString();
      const costModeLabel = laborFlatMode
        ? `Coste plano ${laborFlatRate} EUR/h · todas las horas`
        : `Contratadas ${DEFAULT_CONTRACTED_RATE} EUR/h + extras ${DEFAULT_EXTRA_RATE} EUR/h`;
      const summary = table(
        ["Métrica", "Valor", "Unidad", "Calidad / definición"],
        [
          ["Fecha inicial", analysisFrom, "fecha", "Incluida"],
          ["Fecha final", analysisTo, "fecha", "Excluida"],
          ["Generado", reportGeneratedAt, "UTC", "Momento de exportación"],
          ["Modo coste laboral", laborFlatMode ? "plano" : "real contratado", "modo", costModeLabel],
          ["Pedidos GO_RIDERS", primaryOrders, "pedidos", "MySQL completados"],
          ["Horas totales pagadas", totalLaborHours, "horas", "FOOD + Amazon + call"],
          ["Horas FOOD", food, "horas", "Cuadrantes cargados"],
          ["Productividad global", food ? primaryOrders / food : 0, "pedidos/rider-h", "Pedidos GO ÷ horas FOOD"],
          ["Coste laboral", reportFleetCost, "EUR", costModeLabel],
          ["Coste por pedido", primaryOrders ? reportFleetCost / primaryOrders : 0, "EUR/pedido", "Coste laboral ÷ pedidos GO"],
          ["Ingreso comercial GO", commercialRevenue, "EUR", "Comisión + delivery fee GO"],
          ["Margen operativo", operatingMargin, "EUR", "Ingreso comercial GO − coste laboral"],
          ["Gastos globales prorrateados", reportFixedCost, "EUR", expenseMode === "historical-average" ? `Referencia real ${monthlyEstimate} EUR/mes + personal fijo ${personnelMonthlyCost(fixedExpenses)} EUR/mes` : "Detalle configurable por días reales y vigencia"],
          ["Margen neto aproximado", netMargin, "EUR", "Margen operativo − gastos globales"],
          ["Franjas baja utilización", lowUtilization.length, "franjas", "ETA; carga inferior a 2,5"],
          ["Horas revisables prudentes", reviewableHours, "horas", "Mínimo 1 rider equivalente y objetivo 3,5"],
          ["Ahorro orientativo", reviewableHours * effectiveRate, "EUR", "No es ahorro garantizado"],
          ["Techo matemático", theoreticalReviewableHours * effectiveRate, "EUR", "Objetivo 4 sin buffer operativo"],
          ["Franjas con presión", highPressure.length, "franjas", "Carga superior a 4,5"],
          ["Pedidos sin cobertura FOOD", sum(uncovered, (slot) => slot.orders), "pedidos", "ETA sin horas FOOD registradas"],
        ],
      );
      const restaurantRows: ExcelValue[][] = periodStores.map((row) => {
        const allocation = riderCostAllocation.byWeekAndStore.get(
          `${row.week}|${row.storeId}`,
        );
        const revenue = row.commission + (row.goDeliveryRevenue ?? 0);
        const margin = allocation ? revenue - allocation.cost : "";
        return [
          row.week, row.storeId, row.name, row.orders, row.go, row.store,
          row.pickup, row.subtotal, row.commission, row.goDeliveryRevenue ?? 0,
          revenue, allocation?.riderHours ?? "", allocation?.cost ?? "", margin,
          typeof margin === "number" && revenue ? (margin / revenue) * 100 : "",
          row.storeFeeType ?? "", row.managementRate ?? "",
          row.deliveryGoRate ?? "", row.deliveryStoreRate ?? "",
          row.pickupRate ?? "", row.appGoOrders ?? 0, row.enteredGoOrders ?? 0,
        ];
      });
      const slotRows: ExcelValue[][] = capacityInsights.map((slot) => {
        const status =
          slot.load === null
            ? "SIN_COBERTURA"
            : slot.load < 2.5
              ? "BAJA_UTILIZACION"
              : slot.load < 3.5
                ? "MODERADA"
                : slot.load <= 4.5
                  ? "EQUILIBRADA"
                  : "PRESION_ELEVADA";
        const prudentHours =
          slot.load !== null && slot.load < 2.5 && slot.orders > 0
            ? Math.max(0, slot.gapHours)
            : 0;
        return [
          slot.day + 1, DAYS[slot.day], slot.hour, slot.observed, slot.orders,
          slot.coverage, slot.load ?? "", status, prudentHours,
          prudentHours * effectiveRate,
        ];
      });
      const etaOrderCounts = new Map<string, number>();
      for (const [date, hour] of fleet.etaGoOrders ?? []) {
        const key = `${date}|${hour}`;
        etaOrderCounts.set(key, (etaOrderCounts.get(key) ?? 0) + 1);
      }
      const dailyRows: ExcelValue[][] = [];
      for (
        let date = analysisFrom;
        date < analysisTo;
        date = shiftIso(date, 1)
      ) {
        for (const hour of capacityHours) {
          const slotStart = Date.parse(
            `${date}T${String(hour).padStart(2, "0")}:00:00Z`,
          );
          const slotEnd = slotStart + 3_600_000;
          let coverage = 0;
          const foodRiders = new Set<string>();
          const otherActivities = new Set<string>();
          for (const quadrant of quadrants) {
            for (const shift of quadrant.shifts) {
              const shiftStart = Date.parse(`${shift.date}T${shift.start}:00Z`);
              const shiftEnd = Date.parse(`${shift.endDate}T${shift.end}:00Z`);
              const overlap = Math.max(
                0,
                Math.min(slotEnd, shiftEnd) - Math.max(slotStart, shiftStart),
              );
              if (!overlap) continue;
              if (shift.activity === "FOOD") {
                coverage += overlap / 3_600_000;
                foodRiders.add(shift.riderName);
              } else {
                otherActivities.add(`${shift.activity}: ${shift.riderName}`);
              }
            }
          }
          const orders = etaOrderCounts.get(`${date}|${hour}`) ?? 0;
          if (!orders && !coverage && !otherActivities.size) continue;
          const load = coverage ? orders / coverage : null;
          const status =
            load === null
              ? orders
                ? "SIN_COBERTURA"
                : "SIN_ACTIVIDAD_FOOD"
              : load < 2.5
                ? "BAJA_UTILIZACION"
                : load < 3.5
                  ? "MODERADA"
                  : load <= 4.5
                    ? "EQUILIBRADA"
                    : "PRESION_ELEVADA";
          dailyRows.push([
            date,
            day(date) + 1,
            DAYS[day(date)],
            hour,
            orders,
            coverage,
            load ?? "",
            status,
            [...foodRiders].sort().join(" | "),
            [...otherActivities].sort().join(" | "),
          ]);
        }
      }
      const riderRows: ExcelValue[][] = riders.map((rider) => {
        const riderCost = riderLaborCost(
          rider.name,
          rider.food,
          rider.amazon + (rider.call ?? 0),
        );
        return [
          rider.name, rider.orders, rider.food, rider.amazon, rider.call,
          rider.rate ?? "", riderCost,
          rider.orders ? riderCost / rider.orders : "",
        ];
      });
      const shiftRows: ExcelValue[][] = quadrants.flatMap((quadrant) =>
        billableShifts(quadrant)
          .filter(
            (shift) =>
              shift.date >= analysisFrom && shift.date < analysisTo,
          )
          .map((shift) => [
            quadrant.year, quadrant.week, quadrant.source, shift.date,
            shift.start, shift.endDate, shift.end, shift.riderName,
            shift.activity, shiftHours(shift), effectiveRate,
            shiftHours(shift) * effectiveRate,
          ]),
      );
      const expenseRows: ExcelValue[][] = fixedExpenses.map((expense) => {
        const monthly = monthlyAmounts(expense);
        const period = prorateFixedExpenses(
          [expense],
          analysisFrom,
          analysisTo,
        );
        return [
          expense.active, expense.name, expense.category, expense.monthlyAmount,
          expense.vatMode, expense.vatRate, expense.validFrom ?? "",
          expense.validToExclusive ?? "", monthly.net, monthly.vat,
          monthly.gross, period.net, period.vat, period.gross,
        ];
      });
      expenseRows.unshift([
        true,
        "MÉTODO APLICADO",
        expenseMode === "historical-average" ? "Total mensual estimado" : "Detalle configurable",
        expenseMode === "historical-average" ? monthlyEstimate + personnelMonthlyCost(fixedExpenses) : "",
        "NONE", 0, analysisFrom, analysisTo,
        reportFixedCost, 0, reportFixedCost, reportFixedCost, 0, reportFixedCost,
      ]);
      const dictionary: ExcelValue[][] = [
        ["Intervalo", "Fecha inicial incluida y fecha final excluida."],
        ["Zona horaria", "Europe/Madrid; MySQL UTC convertido antes de agrupar."],
        ["Demanda operativa", "Pedidos GO_RIDERS agrupados siempre por order.ETA."],
        ["Cobertura", "Solapamiento de turnos con actividad FOOD dentro de la franja."],
        ["Carga", "Pedidos GO_RIDERS ETA ÷ horas FOOD planificadas."],
        ["Baja utilización", "Carga inferior a 2,5 pedidos/rider-h."],
        ["Equilibrada", "Carga entre 3,5 y 4,5 pedidos/rider-h."],
        ["Presión elevada", "Carga superior a 4,5; validar retrasos e incidencias."],
        ["Ahorro orientativo", "Escenario a 3,5 pedidos/h manteniendo al menos 1 rider equivalente; no recomendación automática."],
        ["Ingreso comercial GO", "Comisión más delivery fee reconocido para GO."],
        ["Margen operativo", "Ingreso comercial GO menos coste FOOD completo."],
        ["Margen neto aproximado", "Margen operativo menos los gastos globales prorrateados según el método seleccionado."],
        ["Limitaciones", "ETA no es entrega real; tarifas sin snapshot histórico; gastos y cuadrantes son manuales."],
      ];
      const analysisGuide: ExcelValue[][] = [
        [1, "Validar datos", "Comprobar rango, cuadrantes completos, pedidos sin cobertura y riders sin mapeo antes de recomendar."],
        [2, "Separar hechos de hipótesis", "Indicar qué conclusión procede de datos y cuál requiere validación operativa."],
        [3, "Analizar rentabilidad", "Explicar ingreso comercial, coste FOOD, gastos fijos, margen operativo y margen neto aproximado por separado."],
        [4, "Analizar capacidad", "Priorizar patrones repetidos en Detalle_diario; no concluir solo con la media agregada por día de semana."],
        [5, "Proteger servicio", "No reducir una franja si existen pedidos sin cobertura, presión elevada próxima, retrasos o incidencias sin revisar."],
        [6, "Revisar cuadrante", "Proponer primero ajustes de inicio, fin y solapes; cuantificar horas e impacto económico sin aplicar cambios automáticamente."],
        [7, "Analizar riders", "Contextualizar pedidos/hora con horario, demanda disponible, Amazon y call center; evitar rankings punitivos aislados."],
        [8, "Priorizar acciones", "Presentar impacto, confianza, riesgo, evidencia y dato que debe observarse después de cada acción."],
        [9, "Formato de salida", "Resumen ejecutivo; alertas; oportunidades; cambios de cuadrante; riders; rentabilidad; plan de seguimiento."],
      ];
      await writeXlsxFile([
        { sheet: "Resumen", data: summary },
        {
          sheet: "Restaurantes",
          data: table(
            ["Semana", "Store ID", "Restaurante", "Pedidos", "GO_RIDERS", "STORE_RIDERS", "PICKUP", "Subtotal", "Comisión", "Delivery fee GO", "Ingreso comercial GO", "Horas equivalentes", "Coste riders", "Margen estimado", "% margen GO", "Tipo tarifa", "Tarifa GO origen", "Tarifa tienda→GO", "Tarifa tienda reparte", "Tarifa pickup", "Entró por GO", "Introducido por tienda"],
            restaurantRows,
          ),
        },
        {
          sheet: "Franjas_ETA",
          data: table(
            ["Día ISO", "Día", "Hora", "Días observados", "Pedidos GO", "Horas FOOD", "Pedidos/rider-h", "Estado", "Horas revisables", "Ahorro orientativo EUR"],
            slotRows,
          ),
        },
        {
          sheet: "Detalle_diario",
          data: table(
            ["Fecha", "Día ISO", "Día", "Hora", "Pedidos GO ETA", "Horas FOOD", "Pedidos/rider-h", "Estado", "Riders FOOD", "Otras actividades"],
            dailyRows,
          ),
        },
        {
          sheet: "Riders",
          data: table(
            ["Rider", "Pedidos", "Horas FOOD", "Horas Amazon", "Horas call", "Pedidos/h FOOD", "Coste FOOD", "Coste/pedido"],
            riderRows,
          ),
        },
        {
          sheet: "Cuadrante",
          data: table(
            ["Año", "Semana", "Fuente", "Fecha inicio", "Hora inicio", "Fecha fin", "Hora fin", "Rider", "Actividad", "Horas", "Coste/h", "Coste FOOD"],
            shiftRows,
          ),
        },
        {
          sheet: "Gastos_fijos",
          data: table(
            ["Activo", "Concepto", "Categoría", "Importe introducido", "Modo IVA", "IVA %", "Desde", "Hasta excluida", "Neto mensual", "IVA mensual", "Bruto mensual", "Neto período", "IVA período", "Bruto período"],
            expenseRows,
          ),
        },
        {
          sheet: "Diccionario",
          data: table(["Concepto", "Definición"], dictionary),
        },
        {
          sheet: "Guia_analisis",
          data: table(["Orden", "Bloque", "Instrucción para el análisis"], analysisGuide),
        },
      ]).toFile(`go-direction-informe-${analysisFrom}-${analysisTo}.xlsx`);
    } catch (cause) {
      alert(
        cause instanceof Error
          ? `No se pudo generar el Excel: ${cause.message}`
          : "No se pudo generar el Excel",
      );
    } finally {
      setExportingReport(false);
    }
  };
  return (
    <>
      <Notice>
        <b>
          {hourBasis === "created" ? "Demanda comercial:" : "Entrega estimada:"}
        </b>{" "}
        {hourBasis === "created"
          ? "agrupación por order.created; indica cuándo compra el cliente."
          : "agrupación por order.eta; aproxima cuándo termina la entrega, no la hora real."}{" "}
        Nunca se utiliza <code>order.updated</code> como entrega real.
      </Notice>
      <Panel>
        <div className="toolbar">
          {isLiveView && (
            <div className="comparison-controls">
              <label>
                Explorar{" "}
                <select
                  value={primaryWeek}
                  onChange={(event) => setPrimaryWeek(event.target.value)}
                >
                  <option value="all">Todo el rango</option>
                  {availableWeeks.map((value) => (
                    <option key={value} value={value}>
                      Semana {value} → {shiftIso(value, 7)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="segment-control" aria-label="Comparación">
                <button
                  className={!comparisonEnabled ? "active" : ""}
                  onClick={() => setComparisonEnabled(false)}
                >
                  Sin comparar
                </button>
                <button
                  className={comparisonEnabled ? "active" : ""}
                  onClick={() => setComparisonEnabled(true)}
                >
                  Comparar
                </button>
              </div>
              {comparisonEnabled && (
                <>
                  <label>
                    Semana comparativa{" "}
                    <select
                      value={
                        availableWeeks.some(
                          (value) =>
                            value === compareFrom &&
                            shiftIso(value, 7) === compareTo,
                        )
                          ? compareFrom
                          : "custom"
                      }
                      onChange={(event) => {
                        if (event.target.value === "custom") return;
                        setCompareFrom(event.target.value);
                        setCompareTo(shiftIso(event.target.value, 7));
                      }}
                    >
                      <option value="custom">Otro rango o mes</option>
                      {availableWeeks.map((value) => (
                        <option key={value} value={value}>
                          Semana {value} → {shiftIso(value, 7)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <DateRangePicker
                    from={compareFrom}
                    to={compareTo}
                    label="Otro rango o mes"
                    onApply={(nextFrom, nextTo) => {
                      setCompareFrom(nextFrom);
                      setCompareTo(nextTo);
                    }}
                  />
                </>
              )}
              <span className="comparison-primary-range">
                Período principal: {analysisFrom} → {analysisTo}
              </span>
            </div>
          )}
          {!isLiveView && <b>Semanas</b>}
          {!isLiveView &&
            [37, 38, 39].map((w) => (
              <label key={w}>
                <input
                  type="checkbox"
                  checked={weeks.includes(w)}
                  onChange={() => toggle(w)}
                />{" "}
                S{w}
              </label>
            ))}
          <label>
            Referencia horaria{" "}
            <select
              value={hourBasis}
              onChange={(event) =>
                setHourBasis(event.target.value as "created" | "eta")
              }
            >
              <option value="created">Pedidos creados</option>
              <option value="eta">Entregas estimadas (ETA)</option>
              <option disabled>
                Recogidas estimadas · pendiente validar trayecto
              </option>
            </select>
          </label>
          <label>
            Día{" "}
            <select value={dow} onChange={(e) => setDow(e.target.value)}>
              <option value="all">Todos</option>
              {DAYS.map((d, i) => (
                <option value={i} key={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label>
            Coste/h{" "}
            <input
              className="short"
              type="number"
              value={laborFlatRate}
              min="0"
              step=".25"
              disabled={!laborFlatMode}
              onChange={(e) => setLaborFlatRate(+e.target.value)}
              title={
                laborFlatMode
                  ? "Tarifa plana aplicada a todas las horas"
                  : "Activa el coste plano para editar esta tarifa"
              }
            />
          </label>
          <label className="labor-flat-check">
            <input
              type="checkbox"
              checked={laborFlatMode}
              onChange={(e) => setLaborFlatMode(e.target.checked)}
            />{" "}
            Coste plano (todas las h × Coste/h)
          </label>
          <label>
            Plus €/mes{" "}
            <input
              className="short"
              type="number"
              value={productivityBonusMonthly}
              min="0"
              step="10"
              onChange={(e) => setProductivityBonusMonthly(+e.target.value)}
              title="Media mensual de pluses. Solo se aplica al coste si activas Plus fijo mensual."
            />
          </label>
          <label className="labor-flat-check">
            <input
              type="checkbox"
              checked={productivityBonusFlatMode}
              onChange={(e) => setProductivityBonusFlatMode(e.target.checked)}
            />{" "}
            Plus fijo mensual
          </label>
          <button
            className="btn primary"
            disabled={exportingReport}
            onClick={() => void exportAnalysisReport()}
          >
            <Download size={16} />
            {exportingReport ? "Generando Excel…" : "Descargar informe Excel"}
          </button>
        </div>
        <p className="muted" style={{ margin: "8px 0 0" }}>
          {laborFlatMode
            ? `Modo plano: ${NUM(totalLaborHours, 1)} h × ${EUR(laborFlatRate)}/h (FOOD + Amazon + call).`
            : `Modo real: contratadas ${EUR(DEFAULT_CONTRACTED_RATE)}/h (con SS) + extras ${EUR(DEFAULT_EXTRA_RATE)}/h · ${NUM(laborCost.contractedHours, 1)} h contratadas · ${NUM(laborCost.extraHours, 1)} h extra.`}{" "}
          {productivityBonusFlatMode
            ? `Plus fijo aplicado: ${EUR(productivityBonusMonthly)}/mes → ${EUR(fleetBonus)} en el rango.`
            : `Plus real aplicado: ${EUR(fleetBonusReal)}${
                isLiveView ? "" : " (sin ETA en este rango)"
              } · fijo de referencia ${EUR(fleetBonusFixed)} (activa el check para usarlo).`}
        </p>
      </Panel>
      <Kpis
        x={[
          [
            isLiveView ? "Pedidos GO_RIDERS" : "Pedidos",
            NUM(orders.length),
            hourBasis === "created"
              ? "Hora local de creación"
              : "Hora local estimada de entrega",
          ],
          [
            "Horas totales",
            hasQuadrant ? NUM(totalLaborHours, 1) + " h" : "—",
            hasQuadrant
              ? `FOOD ${NUM(food, 1)} · Amazon ${NUM(amazon, 1)} · Call ${NUM(call, 1)}`
              : "Cuadrante no disponible",
          ],
          [
            "Coste estimado",
            hasQuadrant ? EUR(fleetCost) : "—",
            laborFlatMode
              ? `Plano ${EUR(laborFlatRate)}/h + plus ${EUR(fleetBonus)}`
              : `Horas ${EUR(baseLaborCost)} + plus ${EUR(fleetBonus)}`,
          ],
          [
            "Plus productividad",
            EUR(fleetBonus),
            productivityBonusFlatMode
              ? `Fijo ${EUR(productivityBonusMonthly)}/mes prorrateado`
              : isLiveView
                ? `Real · ped. >${PRODUCTIVITY_BONUS_THRESHOLD} · ${productivityBonus.qualifyingShifts} turnos`
                : `Real no disponible sin ETA · check para fijo ${EUR(productivityBonusMonthly)}/mes`,
          ],
        ]}
      />
      <div className="twocol">
        <Panel
          title={
            hourBasis === "created"
              ? "Pedidos GO_RIDERS creados por hora"
              : "Entregas GO_RIDERS estimadas por hora (ETA)"
          }
          help="Distribución horaria de pedidos GO_RIDERS completados. Created representa compra; ETA aproxima la hora de entrega y puede cruzar medianoche."
        >
          <div className="hourbars">
            {capacityHours.map((hour) => (
              <div key={hour} title={`${hour}h · ${hourly[hour]}`}>
                <span>{hourly[hour]}</span>
                <i
                  style={{
                    height: Math.max(
                      2,
                      (hourly[hour] / Math.max(1, ...hourly)) * 150,
                    ),
                  }}
                />
                <small>{hour}</small>
              </div>
            ))}
          </div>
        </Panel>
        <Panel
          title={
            comparisonEnabled
              ? "Comparación de períodos"
              : "Resumen del período"
          }
          help="Compara pedidos GO_RIDERS y horas FOOD del período principal con un rango independiente. La comparación no modifica el filtro global."
        >
          {isLiveView
            ? comparisonRanges.map((range) => {
                const productivity = range.hours
                  ? range.orders / range.hours
                  : 0;
                return (
                  <div className="comparison-week" key={range.key}>
                    <div className="comparison-title">
                      <b>{range.label}</b>
                      <span>
                        {range.from} → {range.to}
                      </span>
                    </div>
                    <div className="comparison-metrics">
                      <div>
                        <span>Pedidos</span>
                        <strong>
                          {range.key === "comparison" && comparisonState.loading
                            ? "…"
                            : NUM(range.orders)}
                        </strong>
                      </div>
                      <div>
                        <span>Horas comida</span>
                        <strong>{NUM(range.hours, 2)} h</strong>
                      </div>
                      <div>
                        <span>Pedidos/h</span>
                        <strong>
                          {range.hours ? NUM(productivity, 2) : "—"}
                        </strong>
                      </div>
                      <div>
                        <span>Coste estimado</span>
                        <strong>
                          {range.hours
                            ? EUR(
                                range.key === "primary"
                                  ? fleetCost
                                  : range.hours * effectiveRate,
                              )
                            : "—"}
                        </strong>
                      </div>
                      <div>
                        <span>Coste/pedido</span>
                        <strong>
                          {range.orders && range.hours
                            ? EUR(
                                (range.key === "primary"
                                  ? fleetCost
                                  : range.hours * effectiveRate) / range.orders,
                              )
                            : "—"}
                        </strong>
                      </div>
                    </div>
                    <div className="comparison-bar">
                      <i
                        style={{
                          width: `${Math.min(100, productivity * 15)}%`,
                        }}
                      />
                    </div>
                    {range.key === "comparison" && comparisonState.error && (
                      <small className="comparison-error">
                        {comparisonState.error}
                      </small>
                    )}
                  </div>
                );
              })
            : weeks.map((w) => {
                const n = fleet.orders.filter(
                    (x) => fleetWeek(x[0]) === w && isInRange(x[0], from, to),
                  ).length,
                  h = sum(
                    fleet.riders.filter(
                      (x) => x.week === w && weekInRange(START[w], from, to),
                    ),
                    (x) => x.food,
                  );
                return (
                  <div className="wk" key={w}>
                    <b>Semana {w}</b>
                    <span>
                      {n} pedidos · {NUM(h, 1)} h · {h ? NUM(n / h, 2) : "—"}{" "}
                      ped/h
                    </span>
                    <i>
                      <em style={{ width: Math.min(100, n / 12) + "%" }} />
                    </i>
                  </div>
                );
              })}
        </Panel>
      </div>
      <Panel title="Demanda y cobertura del cuadrante">
        <div className="capacity-toolbar">
          <div className="segment-control" aria-label="Métrica del mapa">
            <button
              className={heatMetric === "demand" ? "active" : ""}
              onClick={() => setHeatMetric("demand")}
            >
              Entregas GO · ETA
            </button>
            <button
              className={heatMetric === "coverage" ? "active" : ""}
              onClick={() => setHeatMetric("coverage")}
            >
              Riders planificados
            </button>
            <button
              className={heatMetric === "load" ? "active" : ""}
              onClick={() => setHeatMetric("load")}
            >
              Pedidos/rider-h
            </button>
          </div>
          <span>
            {heatMetric === "demand"
              ? "Media de entregas GO_RIDERS por ETA, día y hora"
              : heatMetric === "coverage"
                ? "Riders FOOD equivalentes simultáneos"
                : "Carga operativa ETA: pedidos GO_RIDERS ÷ horas planificadas"}
          </span>
        </div>
        {heatMetric === "load" && (
          <div className="capacity-legend">
            <span className="low">&lt;2,5 baja utilización</span>
            <span className="medium">2,5–3,5 moderada</span>
            <span className="healthy">3,5–4,5 eficiente</span>
            <span className="saturated">&gt;4,5 posible saturación</span>
            <span className="uncovered">! pedidos sin cobertura FOOD</span>
          </div>
        )}
        <div className="capacity-decision-summary">
          <div className="low">
            <span>Revisar capacidad</span>
            <strong>{lowUtilization.length} franjas</strong>
            <small>
              {NUM(reviewableHours, 1)} h en escenario prudente
            </small>
            <em>
              Ahorro orientativo: {EUR(reviewableHours * effectiveRate)}
            </em>
            <small>
              Techo matemático a 4 ped/h:{" "}
              {EUR(theoreticalReviewableHours * effectiveRate)}
            </small>
          </div>
          <div className="healthy">
            <span>Equilibradas</span>
            <strong>{balanced.length} franjas</strong>
            <small>Entre 3,5 y 4,5 pedidos/rider-h</small>
          </div>
          <div className="saturated">
            <span>Presión elevada</span>
            <strong>{highPressure.length} franjas</strong>
            <small>
              {NUM(theoreticalReinforcement, 1)} h teóricas bajo objetivo 4
            </small>
          </div>
          <div className="uncovered">
            <span>Sin cobertura registrada</span>
            <strong>{NUM(sum(uncovered, (slot) => slot.orders))} pedidos</strong>
            <small>{uncovered.length} franjas para validar</small>
          </div>
        </div>
        <div className="heat capacity-heat">
          <span />
          {capacityHours.map((hour) => (
            <b key={hour}>{hour}h</b>
          ))}
          {capacityValues.map((row, weekday) => (
            <React.Fragment key={weekday}>
              <b>{DAYS[weekday]}</b>
              {row.map((value, column) => (
                <i
                  key={capacityHours[column]}
                  className={`${
                    selectedHeat.day === weekday &&
                    selectedHeat.hour === capacityHours[column]
                      ? "selected"
                      : ""
                  } ${value === null && goHeat[weekday][column] > 0 ? "uncovered" : ""}`}
                  onClick={() =>
                    setSelectedHeat({
                      day: weekday,
                      hour: capacityHours[column],
                    })
                  }
                  title={`${DAYS[weekday]} ${capacityHours[column]}h · ${value === null ? goHeat[weekday][column] > 0 ? `${goHeat[weekday][column]} pedidos sin cobertura FOOD` : "sin actividad" : NUM(value, 1)}`}
                  style={{
                    background: capacityColor(value),
                  }}
                >
                  {value === null
                    ? goHeat[weekday][column] > 0
                      ? `! ${goHeat[weekday][column]}`
                      : "—"
                    : NUM(value, 1)}
                </i>
              ))}
            </React.Fragment>
          ))}
        </div>
        <div className="capacity-detail">
          <div>
            <span>Franja seleccionada</span>
            <strong>
              {DAYS[selectedHeat.day]} · {selectedHeat.hour}:00–
              {(selectedHeat.hour + 1) % 24}:00
            </strong>
          </div>
          <div>
            <span>Pedidos GO</span>
            <strong>{NUM(selectedOrders)}</strong>
          </div>
          <div>
            <span>Horas de cobertura</span>
            <strong>{NUM(selectedCoverage, 2)} h</strong>
          </div>
          <div>
            <span>Carga</span>
            <strong>
              {selectedCoverage
                ? `${NUM(selectedOrders / selectedCoverage, 2)} ped/h`
                : "Sin cobertura"}
            </strong>
          </div>
          <div>
            <span>Coste planificado</span>
            <strong>{EUR(selectedCoverage * effectiveRate)}</strong>
          </div>
        </div>
        <div className="capacity-reading">
          <b>Lectura de la franja seleccionada</b>
          <span>{selectedReading}</span>
          <small>
            Muestra: {observedDays[selectedHeat.day]} {DAYS[selectedHeat.day]} en
            el período. El mapa operativo usa siempre ETA; el escenario de
            ahorro conserva al menos 1 rider equivalente y 3,5 ped/rider-h.
          </small>
        </div>
        <p className="capacity-riders">
          <b>Riders con actividad FOOD en esta franja:</b>{" "}
          {selectedRiders.length ? selectedRiders.join(" · ") : "ninguno"}
        </p>
        {selectedOtherActivities.length > 0 && (
          <p className="capacity-other-activities">
            <b>Personas presentes, pero asignadas a otra actividad:</b>{" "}
            {selectedOtherActivities.join(" · ")}. Estas horas no se cuentan
            como capacidad FOOD.
          </p>
        )}
        <div className="capacity-actions">
          <div>
            <b>1 · Revisa primero la baja utilización recurrente</b>
            <span>
              Prioriza franjas rojas presentes en varias semanas. Ajusta
              solapes o duración antes que eliminar turnos completos.
            </span>
            {lowUtilization.slice(0, 3).map((slot) => (
              <button
                key={`${slot.day}-${slot.hour}`}
                onClick={() => {
                  setHeatMetric("load");
                  setSelectedHeat({ day: slot.day, hour: slot.hour });
                }}
              >
                {DAYS[slot.day]} {slot.hour}h · {NUM(slot.load!, 1)} ped/h
              </button>
            ))}
          </div>
          <div>
            <b>2 · Protege las franjas con presión</b>
            <span>
              Antes de reforzar, confirma retrasos o incidencias. Una carga alta
              puede ser eficiencia o saturación real.
            </span>
            {highPressure.slice(0, 3).map((slot) => (
              <button
                key={`${slot.day}-${slot.hour}`}
                onClick={() => {
                  setHeatMetric("load");
                  setSelectedHeat({ day: slot.day, hour: slot.hour });
                }}
              >
                {DAYS[slot.day]} {slot.hour}h · {NUM(slot.load!, 1)} ped/h
              </button>
            ))}
          </div>
          <div>
            <b>3 · Corrige huecos de datos o cobertura</b>
            <span>
              Los pedidos sin horas planificadas pueden señalar cuadrantes
              incompletos, turnos sin cargar o entregas fuera de horario.
            </span>
            {uncovered.slice(0, 3).map((slot) => (
              <button
                key={`${slot.day}-${slot.hour}`}
                onClick={() => {
                  setHeatMetric("load");
                  setSelectedHeat({ day: slot.day, hour: slot.hour });
                }}
              >
                {DAYS[slot.day]} {slot.hour}h · {slot.orders} pedidos
              </button>
            ))}
          </div>
        </div>
      </Panel>
      <Panel title="Plan recomendado · semana del 2 al 8 de noviembre">
        <div className="staffing-plan-head">
          <div><b>Riders FOOD simultáneos cada 30 minutos · calculado por ETA</b><span>Semana completa · apertura operativa desde las 13:00</span></div>
          <div className="staffing-downloads"><button className="btn" onClick={downloadNovemberStaffingShifts}><Download size={16} /> Turnos CSV</button><button className="btn primary" onClick={downloadNovemberStaffingMap}><Download size={16} /> Mapa SVG</button></div>
        </div>
        <div className="staffing-summary">
          <div><span>Pedidos ETA previstos</span><strong>{NUM(staffingWeekSummary.orders, 1)}</strong></div>
          <div><span>Horas programadas</span><strong>{NUM(staffingWeekSummary.hours, 1)} h</strong></div>
          <div><span>Productividad prevista</span><strong>{NUM(staffingWeekSummary.orders / staffingWeekSummary.hours, 2)} ped/h</strong></div>
          <div><span>Coste estimado</span><strong>{EUR(staffingWeekSummary.cost)}</strong></div>
        </div>
        <div className="staffing-heat" style={{gridTemplateColumns:`145px repeat(${NOVEMBER_STAFFING_SLOTS.length}, minmax(58px, 1fr))`}}><span />
          {NOVEMBER_STAFFING_SLOTS.map(slot => <b key={slot}>{slot}</b>)}
          {NOVEMBER_STAFFING.map(row => <React.Fragment key={row.day}>
            <b className={"holiday" in row ? "holiday-label" : ""}>{row.day}</b>
            {row.riders.map((riders,index) => <i key={NOVEMBER_STAFFING_SLOTS[index]} title={`${row.day} · ${NOVEMBER_STAFFING_SLOTS[index]} · ${row.orders[index]} pedidos ETA · ${riders} riders`} style={{background:staffingColor(riders)}}><strong>{riders} R</strong><small>{row.orders[index]} ped</small></i>)}
          </React.Fragment>)}
        </div>
        <div className="staffing-shift-grid">{NOVEMBER_STAFFING.map(row=>{const summary=staffingSummary(row);return <div key={row.day}><b>{row.day}</b><small className="staffing-day-summary">{NUM(summary.orders,1)} pedidos · {NUM(summary.scheduledHours,1)} h · {EUR(summary.cost)} · {NUM(summary.productivity,2)} ped/h</small>{staffingShifts(row.riders).map((s,i)=><span key={`${s.start}-${s.end}-${i}`}><strong>{s.count} rider{s.count===1?"":"s"}</strong>{s.start}–{s.end}</span>)}</div>})}</div>
        <div className="staffing-plan-note"><b>Cómo leerlo:</b> cada caja representa 30 minutos: arriba muestra riders simultáneos (R) y debajo la carga de pedidos por ETA (ped). El CSV incluye ambos datos y después el esqueleto de entradas y salidas.</div>
      </Panel>
      <Panel title="Coste y productividad individual · cuadrante">
        <div className="toolbar">
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as "orders" | "rate")}
          >
            <option value="orders">Ordenar por pedidos</option>
            <option value="rate">Ordenar por pedidos/hora</option>
          </select>
          <select
            value={ascending ? "asc" : "desc"}
            onChange={(e) => setAscending(e.target.value === "asc")}
          >
            <option value="desc">Mayores primero</option>
            <option value="asc">Menores primero</option>
          </select>
        </div>
        <div className="rider-productivity-chart">
          <div className="rider-chart-summary">
            <div>
              <span>Media del ranking</span>
              <strong>
                {averageRiderRate ? NUM(averageRiderRate, 2) : "—"}
              </strong>
              <small>pedidos/hora</small>
            </div>
            <div>
              <span>Mayor productividad</span>
              <strong>{visualRiders[0]?.name ?? "—"}</strong>
              <small>
                {visualRiders[0]?.rate
                  ? `${NUM(visualRiders[0].rate, 2)} pedidos/hora`
                  : "Sin datos"}
              </small>
            </div>
            <div>
              <span>Menor coste/pedido</span>
              <strong>{mostEfficient?.name ?? "—"}</strong>
              <small>
                {mostEfficient
                  ? EUR(
                      riderLaborCost(
                        mostEfficient.name,
                        mostEfficient.food,
                        mostEfficient.amazon + (mostEfficient.call ?? 0),
                      ) / mostEfficient.orders,
                    )
                  : "Sin datos"}
              </small>
            </div>
          </div>
          <div className="rider-chart-head">
            <span>Rider</span>
            <span>Productividad relativa</span>
            <span>Pedidos/h</span>
            <span>Coste/pedido</span>
          </div>
          {visualRiders.map((rider) => {
            const riderCost = riderLaborCost(
              rider.name,
              rider.food,
              rider.amazon + (rider.call ?? 0),
            );
            return (
            <div className="rider-chart-row" key={rider.name}>
              <div className="rider-identity">
                <span>{rider.name.slice(0, 2).toUpperCase()}</span>
                <b title={rider.name}>{rider.name}</b>
              </div>
              <div className="rider-chart-track">
                <i
                  style={{ width: `${(rider.rate! / maxRiderRate) * 100}%` }}
                />
              </div>
              <strong>{NUM(rider.rate!, 2)} ped/h</strong>
              <small>
                {rider.orders && riderCost
                  ? `${EUR(riderCost / rider.orders)}/pedido`
                  : "—"}
              </small>
            </div>
            );
          })}
        </div>
        <div className="tablewrap">
          <table className="rider-cost-table">
            <thead>
              <tr>
                <th>Rider</th>
                <th>Pedidos</th>
                <th>Horas totales</th>
                <th>Horas auxiliares</th>
                <th>Coste laboral</th>
                <th>Pedidos/hora</th>
                <th>Coste/pedido</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => {
                const hours = r.food + r.amazon + (r.call ?? 0);
                const riderCost = riderLaborCost(r.name, r.food, r.amazon + (r.call ?? 0));
                return (
                <tr key={r.name}>
                  <td>
                    <span className="shop">{r.name}</span>
                  </td>
                  <td>{NUM(r.orders)}</td>
                  <td>{hours ? `${NUM(hours, 2)} h` : "—"}</td>
                  <td>
                    {r.amazon || r.call
                      ? `${r.amazon ? `Amazon ${NUM(r.amazon, 2)} h` : ""}${r.amazon && r.call ? " · " : ""}${r.call ? `Call ${NUM(r.call, 2)} h` : ""}`
                      : "—"}
                  </td>
                  <td>{hours ? EUR(riderCost) : "—"}</td>
                  <td>{r.rate === null ? "—" : NUM(r.rate, 2)}</td>
                  <td>
                    {r.orders && hours ? EUR(riderCost / r.orders) : "—"}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted productivity-note">
          Pedidos/hora es productividad bruta. El índice ajustado por demanda
          quedará disponible cuando el cuadrante conserve los turnos exactos de
          entrada y salida por día; no se deduce de los totales semanales.
        </p>
      </Panel>
      <div className="twocol fleet-bottom">
        <Panel title="Lectura de productividad">
          <div className="toolbar">
            <span className="quality">PROVISIONAL</span>
          </div>
          <p className="muted">
            La productividad bruta sirve para calcular coste, pero depende de la
            demanda del turno. No debe usarse sola para comparar riders que
            trabajan en días u horas diferentes.
          </p>
        </Panel>
        <Panel title="Actividades y costes">
          <div className="summaryline">
            <span>Comida GO</span>
            <b>
              {NUM(food, 1)} h · {EUR(food * effectiveRate)}
            </b>
          </div>
          <div className="summaryline">
            <span>Amazon (misma tarifa)</span>
            <b>
              {NUM(amazon, 1)} h · {EUR(amazon * effectiveRate)}
            </b>
          </div>
          <div className="summaryline">
            <span>Call center</span>
            <b>
              {NUM(call, 1)} h · {EUR(call * effectiveRate)}
            </b>
          </div>
          <div className="summaryline">
            <span>Total horas riders</span>
            <b>
              {NUM(totalLaborHours, 1)} h · {EUR(baseLaborCost)}
            </b>
          </div>
          <div className="summaryline">
            <span>
              Plus productividad{" "}
              {productivityBonusFlatMode
                ? "(fijo mensual)"
                : `(ped. >${PRODUCTIVITY_BONUS_THRESHOLD}/turno)`}
            </span>
            <b>
              {productivityBonusFlatMode
                ? EUR(fleetBonus)
                : isLiveView
                  ? `${productivityBonus.qualifyingShifts} turnos · ${EUR(fleetBonus)}`
                  : EUR(fleetBonus)}
            </b>
          </div>
          <div className="summaryline">
            <span>Total flota (horas + plus)</span>
            <b>{EUR(fleetCost)}</b>
          </div>
          <div className="summaryline">
            <span>Edelmira + María José (+ Maribel)</span>
            <b>Fijo mensual · fuera del coste/h</b>
          </div>
          <p className="muted">
            Plus real: por turno FOOD (mañana/noche aparte), pedidos por encima
            de {PRODUCTIVITY_BONUS_THRESHOLD} × {EUR(PRODUCTIVITY_BONUS_PER_ORDER)}{" "}
            (cash). El check “Plus fijo mensual” aplica una media (p. ej.{" "}
            {EUR(DEFAULT_PRODUCTIVITY_BONUS_MONTHLY)}/mes, rango típico 150–250)
            prorrateada al período. Call de Edelmira / María José / Maribel no
            entra en horas. Modo{" "}
            {laborFlatMode ? "plano" : "real (contratadas + extras)"}.
            {laborCost.missingContracts.length
              ? ` Sin ficha de contrato: ${laborCost.missingContracts.join(", ")} (cuentan como extra).`
              : ""}
          </p>
        </Panel>
      </div>
    </>
  );
}
function Amazon({
  from,
  to,
  onTotal,
}: {
  from: string;
  to: string;
  onTotal: (n: number) => void;
}) {
  const load = () => {
      try {
        return JSON.parse(
          localStorage.getItem("go-direction-amazon") || "{}",
        ) as Logs;
      } catch {
        return {};
      }
    },
    [logs, setLogs] = useState(load),
    [date, setDate] = useState("2026-09-07"),
    [count, setCount] = useState(45),
    rows = Object.entries(logs)
      .filter(([d]) => isInRange(d, from, to))
      .sort(),
    total = sum(rows, (x) => x[1]);
  useEffect(() => onTotal(total), [total, onTotal]);
  const put = (x: Logs) => {
    setLogs(x);
    localStorage.setItem("go-direction-amazon", JSON.stringify(x));
  };
  return (
    <>
      <Notice>
        Registro manual local. Tarifa de <b>0,80 € por paquete, sin IVA</b>; no
        se duplican aquí costes de turnos mixtos.
      </Notice>
      <Panel title="Registrar paquetes">
        <div className="toolbar">
          <label>
            Fecha{" "}
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Paquetes{" "}
            <input
              className="short"
              type="number"
              min="0"
              value={count}
              onChange={(e) => setCount(+e.target.value)}
            />
          </label>
          <button
            className="btn primary"
            onClick={() =>
              Number.isInteger(count) &&
              count >= 0 &&
              put({ ...logs, [date]: count })
            }
          >
            Guardar
          </button>
          <button
            className="btn"
            onClick={() =>
              csv("amazon.csv", ["fecha", "paquetes"], Object.entries(logs))
            }
          >
            <Download size={16} /> CSV
          </button>
        </div>
      </Panel>
      <Kpis
        x={[
          ["Paquetes", NUM(total)],
          ["Ingresos sin IVA", EUR(amazonRevenue(total)), "0,80 €/paquete"],
          ["Días registrados", NUM(rows.length)],
          ["Margen Amazon", "Pendiente", "Horas exclusivas sin conciliar"],
        ]}
      />
      <Panel title="Registro diario" className="tablepanel">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Semana</th>
              <th>Paquetes</th>
              <th>Ingreso</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(([d, n]) => (
              <tr key={d}>
                <td>{d}</td>
                <td>{monday(d)}</td>
                <td>{n}</td>
                <td>{EUR(amazonRevenue(n))}</td>
                <td>
                  <button
                    className="link"
                    onClick={() => {
                      const x = { ...logs };
                      delete x[d];
                      put(x);
                    }}
                  >
                    Eliminar
                  </button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5}>Sin registros en el rango.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
    </>
  );
}
function Issues({ rows }: { rows: IssueRow[] }) {
  const [sub, setSub] = useState(40),
    [rate, setRate] = useState(18),
    [fee, setFee] = useState(2.5),
    [issue, setIssue] = useState<IssueType>("GO"),
    [delivery, setDelivery] = useState<DeliveryType>("GO_RIDERS"),
    r = orderEconomics(sub, rate, fee, delivery, issue);
  const byResponsible = (["GO", "STORE", "USER"] as const).map((responsible) => {
    const scoped = rows.filter((row) => row.responsible === responsible);
    return { responsible, count: scoped.length,
      amount: sum(scoped, (row) => row.issueAmount ?? 0),
      commission: sum(scoped, (row) => row.commission ?? 0),
      lostDelivery: sum(scoped, (row) => row.lostGoDeliveryRevenue ?? 0) };
  });
  const go = byResponsible[0];
  return (
    <>
      <Notice>
        El responsable es una dimensión económica: si es GO, el importe y el
        delivery fee perdido se señalan como impacto para GO. <code>amount</code>
        todavía no está conciliado con contabilidad ni reembolsos.
      </Notice>
      <Kpis x={[
        ["Incidencias", NUM(rows.length), "Pedidos afectados"],
        ["Importe registrado", EUR(sum(rows, row => row.issueAmount ?? 0)), "Todos los responsables"],
        ["Soportado por GO", EUR(go.amount), `${go.count} incidencias GO`],
        ["Pérdida envío GO", EUR(go.lostDelivery), "Delivery fee no reconocido"],
      ]} />
      <div className="issue-responsibility-grid">{byResponsible.map((item) => (
        <div className={`responsibility-card responsibility-${item.responsible.toLowerCase()}`} key={item.responsible}>
          <span>Responsable</span><strong>{item.responsible}</strong><b>{item.count} incidencias</b>
          <small>Importe {EUR(item.amount)} · Comisión {EUR(item.commission)}</small>
        </div>
      ))}</div>
      <Panel title="Detalle de incidencias" className="tablepanel">
        <div className="tablewrap"><table><thead><tr><th>Fecha / pedido</th><th>Restaurante</th>
          <th>Responsable</th><th>Descripción</th><th>Importe</th><th>Comisión</th>
          <th>Envío perdido GO</th><th>Modalidad</th></tr></thead><tbody>
          {rows.map((row) => <tr key={row.issueId}>
            <td><span className="shop">{row.date}</span><small>Pedido #{row.orderId}{row.relatedOrderId ? ` · relacionado #${row.relatedOrderId}` : ""}</small></td>
            <td>{row.storeName}</td><td><span className={`owner-pill owner-${row.responsible.toLowerCase()}`}>{row.responsible}</span></td>
            <td className="issue-description">{row.description || "Sin descripción"}</td>
            <td>{row.issueAmount == null ? "No informado" : EUR(row.issueAmount)}</td>
            <td>{row.commission == null ? "No disponible" : EUR(row.commission)}</td>
            <td>{row.lostGoDeliveryRevenue == null ? "No disponible" : EUR(row.lostGoDeliveryRevenue)}</td>
            <td>{row.deliveryType || "—"}</td>
          </tr>)}
          {!rows.length && <tr><td colSpan={8}>Sin incidencias en el rango seleccionado.</td></tr>}
        </tbody></table></div>
      </Panel>
      <Panel title="Simulador de impacto por pedido">
        <div className="formgrid">
          <label>
            Subtotal €
            <input
              type="number"
              min="0"
              value={sub}
              onChange={(e) => setSub(+e.target.value)}
            />
          </label>
          <label>
            Tarifa %
            <input
              type="number"
              min="0"
              value={rate}
              onChange={(e) => setRate(+e.target.value)}
            />
          </label>
          <label>
            Envío €
            <input
              type="number"
              min="0"
              value={fee}
              onChange={(e) => setFee(+e.target.value)}
            />
          </label>
          <label>
            Incidencia
            <select
              value={issue}
              onChange={(e) => setIssue(e.target.value as IssueType)}
            >
              <option value="NONE">Ninguna</option>
              <option>GO</option>
              <option>USER</option>
              <option>STORE</option>
            </select>
          </label>
          <label>
            Modalidad
            <select
              value={delivery}
              onChange={(e) => setDelivery(e.target.value as DeliveryType)}
            >
              <option>GO_RIDERS</option>
              <option>STORE_RIDERS</option>
              <option>PICKUP_IN_STORE</option>
            </select>
          </label>
        </div>
      </Panel>
      <Kpis
        x={[
          ["Comisión", EUR(r.commission), "Subtotal × tarifa"],
          [
            "Delivery fee GO",
            EUR(r.goDeliveryRevenue),
            issue === "GO" ? "Excluido por incidencia GO" : "Según modalidad",
          ],
          ["Ingreso ilustrativo", EUR(r.commercialRevenue), "Antes de costes"],
          ["Cobro efectivo", "No calculado", "Requiere conciliación"],
        ]}
      />
    </>
  );
}
function Summary({ amazon }: { amazon: number }) {
  return (
    <>
      <Kpis
        x={[
          [
            "Estado",
            isLiveView ? "MySQL real" : "Demo local",
            isLiveView ? "Conexión de solo lectura" : "Sin conexión AWS",
          ],
          [
            "Comisión",
            isLiveView ? "Real verificada" : "Histórica",
            isLiveView ? "Según tarifa y modalidad" : "Tarifas por validar",
          ],
          ["Amazon", EUR(amazonRevenue(amazon)), amazon + " paquetes locales"],
          ["Call center fijo", EUR(1500), "Bruto mensual · 2 personas"],
        ]}
      />
      <div className="twocol">
        <Panel title="Disponible">
          <p className="check">✓ Demanda horaria, semanas y mapa de calor</p>
          <p className="check">
            ✓ Restaurantes, modalidades y comisión histórica
          </p>
          <p className="check">✓ Incidencias reales por responsable e impacto</p>
          <p className="check">✓ Actividad de caja por día y método de pago</p>
        </Panel>
        <Panel title="Pendiente de conciliación">
          <p className="warning">! Margen real y delivery fee GO</p>
          <p className="warning">! Ranking individual certificado</p>
          <p className="warning">! Conciliación bancaria y reembolsos</p>
        </Panel>
      </div>
    </>
  );
}
function Cash({ rows }: { rows: CashRow[] }) {
  const paid = sum(rows, row => row.totalPaid ?? 0),
    orderTotal = sum(rows, row => row.orderTotal ?? 0),
    commissions = sum(rows, row => row.commission),
    deliveryRevenue = sum(rows, row => row.goDeliveryRevenue ?? 0),
    inStoreRows = rows.filter(row => row.paymentMethod === "PAY_IN_STORE"),
    inStore = sum(inStoreRows, row => row.totalPaid ?? row.orderTotal ?? 0),
    receivable = sum(inStoreRows, row => row.commission + (row.goDeliveryRevenue ?? 0));
  const methods = [...new Set(rows.map(row => row.paymentMethod))].map(method => ({
    method, orders: sum(rows.filter(row => row.paymentMethod === method), row => row.orders),
    amount: sum(rows.filter(row => row.paymentMethod === method), row => row.totalPaid ?? 0),
  })).sort((a, b) => b.amount - a.amount);
  const days = [...new Set(rows.map(row => row.date))].map(date => ({ date,
    amount: sum(rows.filter(row => row.date === date), row => row.totalPaid ?? 0),
    orders: sum(rows.filter(row => row.date === date), row => row.orders) }));
  const maxDay = Math.max(1, ...days.map(day => day.amount));
  const maxMethod = Math.max(1, ...methods.map(method => method.amount));
  return (
    <>
      <Notice>
        <code>PAY_IN_STORE</code> es método de pago, no modalidad de entrega.
        Los importes son registros de pedidos, no conciliación bancaria. En
        PAY_IN_STORE cobra la tienda y GO mantiene sus comisiones a cobrar.
      </Notice>
      <Kpis x={[
        ["Cobro registrado", EUR(paid), `${NUM(sum(rows, row => row.orders))} pedidos`],
        ["Cobrado en tienda", EUR(inStore), "No entra directamente en caja GO"],
        ["A cobrar por GO", EUR(receivable), "Comisión + envío GO de PAY_IN_STORE"],
        ["Ingreso comercial GO", EUR(commissions + deliveryRevenue), "Devengado, no caja bancaria"],
      ]} />
      <div className="twocol cash-visuals"><Panel title="Actividad diaria de caja">
        <div className="cash-day-chart">{days.map(day => <div key={day.date} title={`${day.date}: ${EUR(day.amount)}`}>
          <b>{EUR(day.amount)}</b><i style={{ height: `${Math.max(3, day.amount / maxDay * 100)}%` }} /><small>{day.date.slice(5)}</small>
        </div>)}</div>
      </Panel><Panel title="Cobros por método">
        <div className="cash-methods">{methods.map(item => <div key={item.method}>
          <span>{item.method}<small>{item.orders} pedidos</small></span><i><em style={{ width: `${item.amount / maxMethod * 100}%` }} /></i><b>{EUR(item.amount)}</b>
        </div>)}</div>
      </Panel></div>
      <Panel title="Lectura del período"><div className="cash-reconciliation">
        <div><span>Total pedidos</span><strong>{EUR(orderTotal)}</strong></div>
        <div><span>Total pagado registrado</span><strong>{EUR(paid)}</strong></div>
        <div><span>Diferencia sin conciliar</span><strong>{EUR(orderTotal - paid)}</strong></div>
        <div><span>Comisiones devengadas</span><strong>{EUR(commissions)}</strong></div>
      </div></Panel>
    </>
  );
}
function App() {
  const initialRange = loadStoredDateRange();
  const [page, setPage] = useState<Page>("summary"),
    [from, setFrom] = useState(initialRange.from),
    [to, setTo] = useState(initialRange.to),
    [amazon, setAmazon] = useState(0),
    [hourBasis, setHourBasis] = useState<"created" | "eta">("created"),
    [live, setLive] = useState(true),
    [fixedExpenses, setFixedExpenses] = useState<FixedExpense[]>(() =>
      loadFixedExpenses(),
    ),
    [expenseMode, setExpenseMode] = useState<ExpenseMode>(() =>
      localStorage.getItem(EXPENSE_MODE_STORAGE_KEY) === "configured-grid"
        ? "configured-grid"
        : "historical-average",
    ),
    [monthlyEstimate, setMonthlyEstimate] = useState(() => {
      const stored = Number(localStorage.getItem(MONTHLY_ESTIMATE_STORAGE_KEY));
      return stored > 0 ? stored : Number(REAL_MONTHLY_AVERAGE.toFixed(2));
    }),
    [sharedExpensesLoaded, setSharedExpensesLoaded] = useState(false),
    [laborFlatMode, setLaborFlatMode] = useState(false),
    [laborFlatRate, setLaborFlatRate] = useState(9),
    [productivityBonusFlatMode, setProductivityBonusFlatMode] = useState(false),
    [productivityBonusMonthly, setProductivityBonusMonthly] = useState(
      DEFAULT_PRODUCTIVITY_BONUS_MONTHLY,
    );
  useEffect(() => {
    localStorage.setItem(
      DATE_RANGE_STORAGE_KEY,
      JSON.stringify({ from, to }),
    );
  }, [from, to]);
  useEffect(() => {
    let active = true;
    loadSharedFixedExpenses()
      .then((expenses) => {
        if (active) {
          setFixedExpenses(expenses);
          setSharedExpensesLoaded(true);
        }
      })
      .catch((error) => console.error(error));
    return () => { active = false; };
  }, []);
  useEffect(() => saveFixedExpenses(fixedExpenses), [fixedExpenses]);
  useEffect(() => localStorage.setItem(EXPENSE_MODE_STORAGE_KEY, expenseMode), [expenseMode]);
  useEffect(() => localStorage.setItem(MONTHLY_ESTIMATE_STORAGE_KEY, String(monthlyEstimate)), [monthlyEstimate]);
  useEffect(() => {
    if (!sharedExpensesLoaded) return;
    const timeout = window.setTimeout(() => {
      void saveSharedFixedExpenses(fixedExpenses).catch((error) =>
        console.error(error),
      );
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [fixedExpenses, sharedExpensesLoaded]);
  const liveState = useLiveData(live, API_TOKEN, from, to, hourBasis);
  const quadrantState = useQuadrants();
  const activeRiderHours = useMemo(() => {
    const result = new Map<
      string,
      {
        foodHours: number;
        amazonHours: number;
        callHours: number;
        displayName?: string;
      }
    >();
    for (const quadrant of quadrantState.quadrants) {
      const weekPrefix = `${quadrant.weekStart}|`;
      for (const shift of billableShifts(quadrant)) {
        if (!isInRange(shift.date, from, to)) continue;
        // Edelmira / María José / Maribel: coste fijo mensual, no horas de rider.
        if (isExcludedFromHourlyLabor(shift.riderName)) continue;
        const key = `${weekPrefix}name:${normalizeName(shift.riderName)}`;
        const row = result.get(key) ?? {
          foodHours: 0,
          amazonHours: 0,
          callHours: 0,
          displayName: shift.riderName,
        };
        const hours = shiftHours(shift);
        if (shift.activity === "FOOD") row.foodHours += hours;
        if (shift.activity === "AMAZON") row.amazonHours += hours;
        if (shift.activity === "CALL_CENTER") row.callHours += hours;
        result.set(key, row);
      }
      for (const mapping of quadrant.riderMappings ?? []) {
        const row = result.get(
          `${weekPrefix}name:${normalizeName(mapping.riderName)}`,
        );
        if (row) result.set(`${weekPrefix}id:${mapping.riderId}`, row);
      }
    }
    for (const rider of quadrant38.riders) {
      const key = `${quadrant38.weekStart}|id:${rider.riderId}`;
      if (
        !result.has(key) &&
        from <= quadrant38.weekStart &&
        to >= quadrant38.weekEndExclusive
      )
        result.set(key, { ...rider, displayName: rider.name });
    }
    return result;
  }, [from, quadrantState.quadrants, to]);
  const laborOptions = useMemo(
    () => ({
      mode: (laborFlatMode ? "flat" : "real") as LaborCostMode,
      flatRate: laborFlatRate,
      contractedRate: DEFAULT_CONTRACTED_RATE,
      extraRate: DEFAULT_EXTRA_RATE,
    }),
    [laborFlatMode, laborFlatRate],
  );
  const riderCostAllocation = useMemo(() => {
    const rates = blendedRateByWeek(
      quadrantState.quadrants,
      from,
      to,
      laborOptions,
    );
    const nonFoodIdleByWeek = new Map<string, number>();
    for (const quadrant of quadrantState.quadrants) {
      const weekFrom =
        quadrant.weekStart > from ? quadrant.weekStart : from;
      const weekTo =
        quadrant.weekEndExclusive < to ? quadrant.weekEndExclusive : to;
      if (weekTo <= weekFrom) continue;
      const labor = computeLaborCost(
        [quadrant],
        weekFrom,
        weekTo,
        laborOptions,
      );
      if (!labor.totalHours) continue;
      const foodHours = quadrantFoodHoursInRange(
        [quadrant],
        weekFrom,
        weekTo,
      );
      const nonFoodHours = Math.max(0, labor.totalHours - foodHours);
      if (nonFoodHours > 0) {
        nonFoodIdleByWeek.set(
          quadrant.weekStart,
          nonFoodHours * labor.blendedRate,
        );
      }
    }
    // Plus según modo Flota: fijo mensual o real ped.>11 × 0,40 €/turno.
    if (productivityBonusFlatMode) {
      for (const quadrant of quadrantState.quadrants) {
        const days = weekOverlapDays(
          quadrant.weekStart,
          quadrant.weekEndExclusive,
          from,
          to,
        );
        if (!days) continue;
        nonFoodIdleByWeek.set(
          quadrant.weekStart,
          (nonFoodIdleByWeek.get(quadrant.weekStart) ?? 0) +
            productivityBonusMonthly * (days / 30),
        );
      }
    } else {
      const bonus = computeProductivityBonus(
        quadrantState.quadrants,
        liveState.data?.riderOrderEtas ?? [],
        from,
        to,
      );
      for (const shift of bonus.shifts) {
        if (!shift.bonusEUR) continue;
        const week = monday(shift.date);
        nonFoodIdleByWeek.set(
          week,
          (nonFoodIdleByWeek.get(week) ?? 0) + shift.bonusEUR,
        );
      }
    }
    return allocateRiderCostBySlot(
      quadrantState.quadrants,
      liveState.data?.storeGoHours ?? [],
      from,
      to,
      {
        rateForWeek: (weekStart, quadrant) =>
          rates.get(weekStart) ?? quadrant.hourlyCost,
        nonFoodIdleByWeek,
      },
    );
  }, [
    from,
    laborOptions,
    liveState.data?.riderOrderEtas,
    liveState.data?.storeGoHours,
    productivityBonusFlatMode,
    productivityBonusMonthly,
    quadrantState.quadrants,
    to,
  ]);
  const quadrantWeeks = useMemo(
    () => new Set(quadrantState.quadrants.map((row) => row.weekStart)),
    [quadrantState.quadrants],
  );
  const fixedCostForPeriod = useMemo(
    () => selectedExpenseCost(expenseMode, monthlyEstimate, fixedExpenses, from, to).net,
    [expenseMode, fixedExpenses, from, monthlyEstimate, to],
  );
  isLiveView = Boolean(live && liveState.data);
  if (isLiveView && liveState.data) {
    stores = liveState.data.stores.map((r) => ({
      ...r,
      subtotal: r.subtotal ?? 0,
      deliveryFee: r.deliveryFee ?? 0,
      goDeliveryRevenue: r.goDeliveryRevenue ?? undefined,
      commission: r.commission ?? 0,
      subtotalGo: r.subtotalGo ?? undefined,
      subtotalStore: r.subtotalStore ?? undefined,
      subtotalPickup: r.subtotalPickup ?? undefined,
      commissionGo: r.commissionGo ?? undefined,
      commissionStore: r.commissionStore ?? undefined,
      commissionPickup: r.commissionPickup ?? undefined,
      storeDeliveryFee: r.storeDeliveryFee ?? undefined,
      managementRate: r.managementRate ?? undefined,
      deliveryGoRate: r.deliveryGoRate ?? undefined,
      deliveryStoreRate: r.deliveryStoreRate ?? undefined,
      pickupRate: r.pickupRate ?? undefined,
      appGoSubtotal: r.appGoSubtotal ?? undefined,
      appStoreSubtotal: r.appStoreSubtotal ?? undefined,
      appPickupSubtotal: r.appPickupSubtotal ?? undefined,
      enteredGoSubtotal: r.enteredGoSubtotal ?? undefined,
      enteredStoreSubtotal: r.enteredStoreSubtotal ?? undefined,
      enteredPickupSubtotal: r.enteredPickupSubtotal ?? undefined,
      appGoCommission: r.appGoCommission ?? undefined,
      appStoreCommission: r.appStoreCommission ?? undefined,
      appPickupCommission: r.appPickupCommission ?? undefined,
      enteredGoCommission: r.enteredGoCommission ?? undefined,
      enteredStoreCommission: r.enteredStoreCommission ?? undefined,
      enteredPickupCommission: r.enteredPickupCommission ?? undefined,
    }));
    fleet = {
      orders: liveState.data.hours.flatMap((r) =>
        Array.from(
          { length: r.orders },
          () => [r.date, r.hour] as [string, number],
        ),
      ),
      goOrders: liveState.data.goHours.flatMap((r) =>
        Array.from(
          { length: r.orders },
          () => [r.date, r.hour] as [string, number],
        ),
      ),
      etaGoOrders: liveState.data.goEtaHours.flatMap((r) =>
        Array.from(
          { length: r.orders },
          () => [r.date, r.hour] as [string, number],
        ),
      ),
      riders: liveState.data.riders.map((r) => {
        const operationalNumber = /^Rider\s+(\d+)$/i.exec(r.name)?.[1];
        const weekPrefix = `${r.weekStart}|`;
        const shift =
          activeRiderHours.get(`${weekPrefix}id:${r.riderId}`) ??
          (operationalNumber
            ? activeRiderHours.get(`${weekPrefix}id:${operationalNumber}`)
            : undefined) ??
          activeRiderHours.get(`${weekPrefix}name:${normalizeName(r.name)}`);
        return {
          week: Number(r.weekStart.slice(5, 7)),
          weekStart: r.weekStart,
          name: shift?.displayName ?? r.name,
          orders: r.orders,
          food: shift?.foodHours ?? 0,
          amazon: shift?.amazonHours ?? 0,
          call: shift?.callHours ?? 0,
        };
      }),
    };
    liveIssueSummary = (["GO", "STORE", "USER"] as const)
      .map((responsible) =>
        `${responsible}: ${liveState.data!.issues.filter((row) => row.responsible === responsible).length}`,
      )
      .join(" · ");
  } else {
    stores = demoStores;
    fleet = demoFleet;
    liveIssueSummary = "";
  }
  const nav: [Page, string, React.ReactNode][] = [
      ["summary", "Resumen", <LayoutDashboard />],
      ["annual", "Visión anual", <CalendarRange />],
      ["stores", "Restaurantes", <Store />],
      ["fleet", "Flota y costes", <Truck />],
      ["quadrants", "Cuadrantes", <CalendarDays />],
      ["amazon", "Amazon", <PackageCheck />],
      ["issues", "Incidencias", <Boxes />],
      ["cash", "Caja y cobros", <WalletCards />],
      ["settings", "Configuración", <SettingsIcon />],
    ],
    title = nav.find((x) => x[0] === page)![1];
  const showGlobalRange = page !== "annual";
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">GO</div>
          <div>
            <strong>GO Direction</strong>
            <small>Panel de dirección</small>
          </div>
        </div>
        <div className="nav-title">ANÁLISIS EMPRESARIAL</div>
        {nav.map(([id, label, icon]) => (
          <button
            key={id}
            className={"nav " + (page === id ? "active" : "")}
            onClick={() => setPage(id)}
          >
            {React.cloneElement(icon as React.ReactElement<{ size: number }>, {
              size: 17,
            })}
            {label}
          </button>
        ))}
        <div className="sidebar-bottom">
          <span className="statusdot" />{" "}
          {isLiveView ? "MySQL real · Solo lectura" : "Demo local"}
        </div>
      </aside>
      <main className="main">
        <header>
          <div className="breadcrumbs">
            GO DELIVERY <span>/</span> {title}
          </div>
          <div className="identity">UTRERA · CITY 1</div>
        </header>
        <div className="content">
          <div className="toprow">
            <div>
              <div className="eyebrow">
                CONTROL ECONÓMICO · DATOS ETIQUETADOS
              </div>
              <div className="page-title-line">
                <h1>{title}</h1>
                <InfoTip text={PAGE_HELP[page]} label={`Acerca de ${title}`} />
              </div>
              <p>Herramienta independiente para análisis y conciliación.</p>
            </div>
            <span className="quality">
              {isLiveView
                ? "MYSQL REAL + CAMPOS VERIFICADOS"
                : "HISTÓRICO + ESTIMADO + SIMULADO"}
            </span>
          </div>
          <Panel className="global">
            <div className="toolbar">
              {showGlobalRange ? (
                <>
                  <DateRangePicker
                    from={from}
                    to={to}
                    onApply={(nextFrom, nextTo) => {
                      setFrom(nextFrom);
                      setTo(nextTo);
                    }}
                  />
                  <InfoTip text={helpFor("Período")} />
                  <span className="range">Filtro global activo</span>
                </>
              ) : (
                <span className="range">
                  Visión anual · rango propio hasta 12 meses
                </span>
              )}
              <ConnectionControls
                live={live}
                setLive={setLive}
                loading={liveState.loading}
                error={liveState.error}
              />
            </div>
          </Panel>
          {page === "annual" ? (
            <AnnualOverview
              live={live}
              quadrants={quadrantState.quadrants}
              fixedExpenses={fixedExpenses}
              expenseMode={expenseMode}
              monthlyEstimate={monthlyEstimate}
              laborFlatMode={laborFlatMode}
              setLaborFlatMode={setLaborFlatMode}
              laborFlatRate={laborFlatRate}
              setLaborFlatRate={setLaborFlatRate}
              productivityBonusFlatMode={productivityBonusFlatMode}
              setProductivityBonusFlatMode={setProductivityBonusFlatMode}
              productivityBonusMonthly={productivityBonusMonthly}
              setProductivityBonusMonthly={setProductivityBonusMonthly}
            />
          ) : page === "stores" ? (
            <Stores
              from={from}
              to={to}
              riderCostAllocation={riderCostAllocation}
              quadrantWeeks={quadrantWeeks}
              fixedCostForPeriod={fixedCostForPeriod}
              fixedExpenses={fixedExpenses}
              expenseMode={expenseMode}
              monthlyEstimate={monthlyEstimate}
              quadrants={quadrantState.quadrants}
              riderOrderEtas={liveState.data?.riderOrderEtas ?? []}
              laborFlatMode={laborFlatMode}
              laborFlatRate={laborFlatRate}
              productivityBonusFlatMode={productivityBonusFlatMode}
              productivityBonusMonthly={productivityBonusMonthly}
            />
          ) : page === "fleet" ? (
            <Fleet
              from={from}
              to={to}
              hourBasis={hourBasis}
              setHourBasis={setHourBasis}
              quadrants={quadrantState.quadrants}
              riderCostAllocation={riderCostAllocation}
              fixedExpenses={fixedExpenses}
              fixedCostForPeriod={fixedCostForPeriod}
              expenseMode={expenseMode}
              monthlyEstimate={monthlyEstimate}
              laborFlatMode={laborFlatMode}
              setLaborFlatMode={setLaborFlatMode}
              laborFlatRate={laborFlatRate}
              setLaborFlatRate={setLaborFlatRate}
              productivityBonusFlatMode={productivityBonusFlatMode}
              setProductivityBonusFlatMode={setProductivityBonusFlatMode}
              productivityBonusMonthly={productivityBonusMonthly}
              setProductivityBonusMonthly={setProductivityBonusMonthly}
              riderOrderEtas={liveState.data?.riderOrderEtas ?? []}
            />
          ) : page === "quadrants" ? (
            <Quadrants
              {...quadrantState}
              onAnalyze={(weekFrom, weekTo) => {
                setFrom(weekFrom);
                setTo(weekTo);
                setPage("stores");
              }}
            />
          ) : page === "amazon" ? (
            <Amazon from={from} to={to} onTotal={setAmazon} />
          ) : page === "issues" ? (
            <Issues rows={liveState.data?.issues ?? []} />
          ) : page === "cash" ? (
            <Cash rows={liveState.data?.cash ?? []} />
          ) : page === "settings" ? (
            <SettingsView
              from={from}
              to={to}
              expenses={fixedExpenses}
              onChange={setFixedExpenses}
              expenseMode={expenseMode}
              monthlyEstimate={monthlyEstimate}
              onExpenseModeChange={setExpenseMode}
              onMonthlyEstimateChange={setMonthlyEstimate}
            />
          ) : (
            <Summary amazon={amazon} />
          )}
          <footer>
            GO Direction · Aplicación local · Sin API antigua · Sin OpenAI API ·{" "}
            {isLiveView ? "MySQL solo lectura" : "Demo"}
          </footer>
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
