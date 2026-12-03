import { useEffect, useState } from "react";
import { API_TOKEN } from "./auth";

export type LiveStoreRow = {
  week: string;
  storeId: number;
  name: string;
  orders: number;
  subtotal: number | null;
  deliveryFee: number | null;
  goDeliveryRevenue: number | null;
  commission: number | null;
  go: number;
  store: number;
  pickup: number;
  subtotalGo: number | null;
  subtotalStore: number | null;
  subtotalPickup: number | null;
  commissionGo: number | null;
  commissionStore: number | null;
  commissionPickup: number | null;
  storeDeliveryFee: number | null;
  storeFeeType: "PERCENT" | "FIXED" | null;
  managementRate: number | null;
  deliveryGoRate: number | null;
  deliveryStoreRate: number | null;
  pickupRate: number | null;
  appGoOrders: number;
  appStoreOrders: number;
  appPickupOrders: number;
  enteredGoOrders: number;
  enteredStoreOrders: number;
  enteredPickupOrders: number;
  appGoSubtotal: number | null;
  appStoreSubtotal: number | null;
  appPickupSubtotal: number | null;
  enteredGoSubtotal: number | null;
  enteredStoreSubtotal: number | null;
  enteredPickupSubtotal: number | null;
  appGoCommission: number | null;
  appStoreCommission: number | null;
  appPickupCommission: number | null;
  enteredGoCommission: number | null;
  enteredStoreCommission: number | null;
  enteredPickupCommission: number | null;
};
export type HourRow = { date: string; hour: number; orders: number };
export type StoreHourRow = HourRow & { storeId: number };
export type LiveRider = {
  weekStart: string;
  riderId: number;
  name: string;
  orders: number;
  workedHours: number | null;
  ordersPerHour: number | null;
};
export type IssueRow = {
  orderId: number; issueId: number; date: string; storeId: number; storeName: string;
  responsible: "GO" | "USER" | "STORE"; description: string | null;
  issueAmount: number | null; relatedOrderId: number | null; subtotal: number | null;
  deliveryFee: number | null; deliveryType: string | null; paymentMethod: string | null;
  commission: number | null; lostGoDeliveryRevenue: number | null;
};
export type CashRow = {
  date: string; paymentMethod: string; orders: number; orderTotal: number | null;
  totalPaid: number | null; commission: number; goDeliveryRevenue: number | null;
};
export type RiderOrderEtaRow = {
  riderId: number;
  etaLocal: string;
};

export type LiveData = {
  stores: LiveStoreRow[];
  hours: HourRow[];
  goHours: HourRow[];
  goEtaHours: HourRow[];
  storeGoHours: StoreHourRow[];
  riders: LiveRider[];
  riderOrderEtas: RiderOrderEtaRow[];
  issues: IssueRow[];
  cash: CashRow[];
  quality: unknown;
};

const numeric = (value: unknown) =>
  value === null || value === undefined ? null : Number(value);

async function get<T>(
  path: string,
  token: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    signal,
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok)
    throw new Error(body.error || `Error HTTP ${response.status}`);
  return body as T;
}

export function useLiveData(
  enabled: boolean,
  token: string,
  from: string,
  to: string,
  timestamp: "created" | "eta" = "created",
) {
  const [state, setState] = useState<{
    loading: boolean;
    data?: LiveData;
    error?: string;
  }>({ loading: false });
  useEffect(() => {
    if (!enabled || from > to) {
      setState({ loading: false });
      return;
    }
    const controller = new AbortController();
    const query = new URLSearchParams({
      from,
      to,
      cityId: "1",
      timestamp,
    }).toString();
    const authToken = token || API_TOKEN;
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    Promise.all([
      get<{ rows: LiveStoreRow[] }>(
        `/api/stores/weekly?${query}`,
        authToken,
        controller.signal,
      ),
      get<{ rows: HourRow[] }>(
        `/api/orders/hourly?${query}`,
        authToken,
        controller.signal,
      ),
      get<{ rows: HourRow[] }>(
        `/api/orders/hourly?${query}&deliveryType=GO_RIDERS`,
        authToken,
        controller.signal,
      ),
      get<{ rows: LiveRider[] }>(
        `/api/riders/productivity?${query}`,
        authToken,
        controller.signal,
      ),
      get<{ rows: HourRow[] }>(
        `/api/orders/hourly?${new URLSearchParams({ from, to, cityId: "1", timestamp: "eta" }).toString()}&deliveryType=GO_RIDERS`,
        authToken,
        controller.signal,
      ),
      get<{ rows: StoreHourRow[] }>(
        `/api/orders/hourly-by-store?${query}`,
        authToken,
        controller.signal,
      ),
      get<{ rows: IssueRow[] }>(
        `/api/issues?${query}`,
        authToken,
        controller.signal,
      ),
      get<{ rows: CashRow[] }>(
        `/api/cash/activity?${query}`,
        authToken,
        controller.signal,
      ),
      get<{ rows: RiderOrderEtaRow[] }>(
        `/api/riders/order-etas?${new URLSearchParams({ from, to, cityId: "1" }).toString()}`,
        authToken,
        controller.signal,
      ).catch(() => ({ rows: [] as RiderOrderEtaRow[] })),
      get<unknown>("/api/data-quality", authToken, controller.signal),
    ])
      .then(
        ([
          storeResult,
          hourResult,
          goHourResult,
          riderResult,
          goEtaHourResult,
          storeHourResult,
          issueResult,
          cashResult,
          riderOrderEtaResult,
          quality,
        ]) =>
          setState({
            loading: false,
            data: {
              stores: storeResult.rows.map((row) => ({
                ...row,
                week: row.week.slice(0, 10),
                storeId: Number(row.storeId),
                orders: Number(row.orders),
                subtotal: numeric(row.subtotal),
                deliveryFee: numeric(row.deliveryFee),
                goDeliveryRevenue: numeric(row.goDeliveryRevenue),
                commission: numeric(row.commission),
                go: Number(row.go),
                store: Number(row.store),
                pickup: Number(row.pickup),
                subtotalGo: numeric(row.subtotalGo),
                subtotalStore: numeric(row.subtotalStore),
                subtotalPickup: numeric(row.subtotalPickup),
                commissionGo: numeric(row.commissionGo),
                commissionStore: numeric(row.commissionStore),
                commissionPickup: numeric(row.commissionPickup),
                storeDeliveryFee: numeric(row.storeDeliveryFee),
                managementRate: numeric(row.managementRate),
                deliveryGoRate: numeric(row.deliveryGoRate),
                deliveryStoreRate: numeric(row.deliveryStoreRate),
                pickupRate: numeric(row.pickupRate),
                appGoOrders: Number(row.appGoOrders),
                appStoreOrders: Number(row.appStoreOrders),
                appPickupOrders: Number(row.appPickupOrders),
                enteredGoOrders: Number(row.enteredGoOrders),
                enteredStoreOrders: Number(row.enteredStoreOrders),
                enteredPickupOrders: Number(row.enteredPickupOrders),
                appGoSubtotal: numeric(row.appGoSubtotal),
                appStoreSubtotal: numeric(row.appStoreSubtotal),
                appPickupSubtotal: numeric(row.appPickupSubtotal),
                enteredGoSubtotal: numeric(row.enteredGoSubtotal),
                enteredStoreSubtotal: numeric(row.enteredStoreSubtotal),
                enteredPickupSubtotal: numeric(row.enteredPickupSubtotal),
                appGoCommission: numeric(row.appGoCommission),
                appStoreCommission: numeric(row.appStoreCommission),
                appPickupCommission: numeric(row.appPickupCommission),
                enteredGoCommission: numeric(row.enteredGoCommission),
                enteredStoreCommission: numeric(row.enteredStoreCommission),
                enteredPickupCommission: numeric(row.enteredPickupCommission),
              })),
              hours: hourResult.rows.map((row) => ({
                ...row,
                date: row.date.slice(0, 10),
                hour: Number(row.hour),
                orders: Number(row.orders),
              })),
              goHours: goHourResult.rows.map((row) => ({
                ...row,
                date: row.date.slice(0, 10),
                hour: Number(row.hour),
                orders: Number(row.orders),
              })),
              goEtaHours: goEtaHourResult.rows.map((row) => ({
                ...row,
                date: row.date.slice(0, 10),
                hour: Number(row.hour),
                orders: Number(row.orders),
              })),
              storeGoHours: storeHourResult.rows.map((row) => ({
                ...row,
                date: row.date.slice(0, 10),
                hour: Number(row.hour),
                storeId: Number(row.storeId),
                orders: Number(row.orders),
              })),
              riders: riderResult.rows.map((row) => ({
                ...row,
                weekStart: row.weekStart.slice(0, 10),
                riderId: Number(row.riderId),
                orders: Number(row.orders),
                workedHours: numeric(row.workedHours),
                ordersPerHour: numeric(row.ordersPerHour),
              })),
              riderOrderEtas: (riderOrderEtaResult.rows ?? []).map((row) => ({
                riderId: Number(row.riderId),
                etaLocal: String(row.etaLocal).replace(" ", "T").slice(0, 19),
              })),
              issues: issueResult.rows.map((row) => ({
                ...row,
                date: row.date.slice(0, 10),
                orderId: Number(row.orderId), issueId: Number(row.issueId),
                storeId: Number(row.storeId), issueAmount: numeric(row.issueAmount),
                relatedOrderId: numeric(row.relatedOrderId), subtotal: numeric(row.subtotal),
                deliveryFee: numeric(row.deliveryFee), commission: numeric(row.commission),
                lostGoDeliveryRevenue: numeric(row.lostGoDeliveryRevenue),
              })),
              cash: cashResult.rows.map((row) => ({
                ...row, date: row.date.slice(0, 10), orders: Number(row.orders),
                orderTotal: numeric(row.orderTotal), totalPaid: numeric(row.totalPaid),
                commission: Number(row.commission || 0),
                goDeliveryRevenue: numeric(row.goDeliveryRevenue),
              })),
              quality,
            },
          }),
      )
      .catch((error) => {
        if (error.name !== "AbortError")
          setState({
            loading: false,
            error: error instanceof Error ? error.message : "Error de conexión",
          });
      });
    return () => controller.abort();
  }, [enabled, token, from, to, timestamp]);
  return state;
}
