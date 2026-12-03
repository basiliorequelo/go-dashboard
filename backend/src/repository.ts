import type { RowDataPacket } from "mysql2";
import type { AppConfig } from "./config.js";
import { select } from "./db.js";
import {
  dataQuality,
  first,
  has,
  inspectSchema,
  quoteId,
  type SchemaMap,
} from "./schema.js";
import { RequestError } from "./validation.js";

type Filters = {
  from: string;
  to: string;
  cityId: number;
  page?: number;
  pageSize?: number;
  offset?: number;
};

function need(value: string | undefined, message: string): string {
  if (!value) throw new RequestError(message, 422);
  return value;
}

function orderParts(schema: SchemaMap, config: AppConfig) {
  const created = need(
    first(schema, "order", ["created", "createdAt"]),
    "No se ha verificado la fecha de creación de order",
  );
  const status = need(
    first(schema, "order", ["status", "state"]),
    "No se ha verificado el estado de order",
  );
  if (!config.completedStatuses.length)
    throw new RequestError(
      "Configura DB_COMPLETED_STATUSES tras verificar los estados reales",
      422,
    );
  const statusMarks = config.completedStatuses.map(() => "?").join(",");
  let storeJoin = "";
  let storeSubtotal: string | undefined;
  let usesOrderStore = false;
  if (
    has(schema, "order_store", "orderId") &&
    has(schema, "order_store", "storeId")
  ) {
    usesOrderStore = true;
    storeJoin =
      "JOIN `order_store` os ON os.orderId = o.id JOIN `store` s ON s.id = os.storeId";
    if (has(schema, "order_store", "total")) storeSubtotal = "os.total";
  } else if (has(schema, "order", "storeId")) {
    storeJoin = "JOIN `store` s ON s.id = o.storeId";
  } else
    throw new RequestError(
      "No se ha verificado la relación pedido-restaurante",
      422,
    );
  const cityClause = has(schema, "order", "cityId")
    ? "AND o.cityId = ?"
    : has(schema, "store", "cityId")
      ? "AND s.cityId = ?"
      : "";
  return {
    created,
    status,
    statusMarks,
    storeJoin,
    cityClause,
    storeSubtotal,
    usesOrderStore,
  };
}

/**
 * Importes a nivel `order` (p. ej. deliveryFee) se repetían N veces con JOIN
 * order_store multi-tienda. Solo se imputan a la tienda de menor storeId.
 */
function oncePerOrderAmount(
  parts: { usesOrderStore: boolean },
  amountSql: string,
) {
  if (!parts.usesOrderStore) return amountSql;
  return `CASE WHEN os.storeId = (SELECT MIN(osx.storeId) FROM \`order_store\` osx WHERE osx.orderId = o.id) THEN (${amountSql}) ELSE 0 END`;
}

function baseValues(config: AppConfig, filters: Filters, cityClause: string) {
  return [
    filters.from,
    filters.to,
    ...config.completedStatuses,
    ...(cityClause ? [filters.cityId] : []),
  ];
}

export async function listStores(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const name = need(
    first(schema, "store", ["name", "commercialName"]),
    "No se ha verificado el nombre de store",
  );
  const cityClause = has(schema, "store", "cityId") ? "WHERE cityId = ?" : "";
  const values = cityClause
    ? [filters.cityId, filters.pageSize!, filters.offset!]
    : [filters.pageSize!, filters.offset!];
  const rows = await select<RowDataPacket[]>(
    config,
    `SELECT id, ${quoteId(name)} AS name${has(schema, "store", "rateId") ? ", rateId" : ""} FROM \`store\` ${cityClause} ORDER BY id LIMIT ? OFFSET ?`,
    values,
  );
  return {
    source: "mysql-live",
    page: filters.page,
    pageSize: filters.pageSize,
    rows,
  };
}

export async function weeklyStores(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  const name = need(
    first(schema, "store", ["name", "commercialName"]),
    "No se ha verificado el nombre de store",
  );
  const subtotal = first(schema, "order", [
    "subtotal",
    "subTotal",
    "productsSubtotal",
  ]);
  const subtotalValue =
    parts.storeSubtotal ?? (subtotal ? `o.${quoteId(subtotal)}` : undefined);
  const fee = first(schema, "order", ["deliveryFee", "shippingFee"]);
  const deliveryType = first(schema, "order", ["deliveryType"]);
  const issueJoin =
    has(schema, "order", "issueId") && has(schema, "order_issue", "id")
      ? "LEFT JOIN `order_issue` oi ON oi.id = o.issueId"
      : "";
  const issueType =
    issueJoin && has(schema, "order_issue", "type") ? "oi.type" : "NULL";
  const rateReady =
    has(schema, "store", "rateId") &&
    has(schema, "order", "userId") &&
    has(schema, "order", "adminId") &&
    [
      "id",
      "storeFeeType",
      "managedByGoFee",
      "deliveryGoFee",
      "deliveryStoreFee",
      "pickupInStoreFee",
    ].every((column) => has(schema, "rate", column));
  const rateJoin = rateReady ? "LEFT JOIN `rate` rt ON rt.id = s.rateId" : "";
  const typeExpr = deliveryType ? `o.${quoteId(deliveryType)}` : "NULL";
  const goOriginExpr = "(o.userId IS NOT NULL OR o.adminId IS NOT NULL)";
  const subtotalExpr = subtotalValue
    ? `ROUND(SUM(COALESCE(${subtotalValue},0)),2)`
    : "NULL";
  const feeExpr = fee
    ? `ROUND(SUM(${oncePerOrderAmount(parts, `COALESCE(o.${quoteId(fee)},0)`)}),2)`
    : "NULL";
  const goFeeCase =
    fee && deliveryType
      ? oncePerOrderAmount(
          parts,
          `CASE WHEN ${typeExpr}='GO_RIDERS' AND COALESCE(${issueType},'') <> 'GO' THEN COALESCE(o.${quoteId(fee)},0) ELSE 0 END`,
        )
      : "NULL";
  const goFeeExpr =
    goFeeCase === "NULL" ? "NULL" : `ROUND(SUM(${goFeeCase}),2)`;
  const selectedRate = rateReady
    ? `CASE
        WHEN ${goOriginExpr} AND ${typeExpr}='GO_RIDERS' THEN rt.managedByGoFee
        WHEN ${goOriginExpr} AND ${typeExpr}='STORE_RIDERS' THEN rt.deliveryStoreFee
        WHEN ${goOriginExpr} AND ${typeExpr}='PICKUP_IN_STORE' THEN rt.pickupInStoreFee
        WHEN NOT ${goOriginExpr} AND ${typeExpr}='GO_RIDERS' THEN rt.deliveryGoFee
        ELSE 0
      END`
    : "NULL";
  const perOrderCommission =
    rateReady && subtotalValue && deliveryType
      ? `CASE WHEN rt.storeFeeType='PERCENT' THEN COALESCE(${subtotalValue},0) * (${selectedRate}) / 100 WHEN rt.storeFeeType='FIXED' THEN (${selectedRate}) ELSE NULL END`
      : "NULL";
  const commissionExpr =
    perOrderCommission === "NULL"
      ? "NULL"
      : `ROUND(SUM(${perOrderCommission}),2)`;
  const commercialExpr =
    perOrderCommission !== "NULL" && goFeeCase !== "NULL"
      ? `ROUND(SUM((${perOrderCommission}) + (${goFeeCase})),2)`
      : "NULL";
  const sumByType = (value: string, type: string) =>
    `ROUND(SUM(CASE WHEN ${typeExpr}='${type}' THEN COALESCE(${value},0) ELSE 0 END),2)`;
  const commissionByType = (type: string) =>
    perOrderCommission === "NULL"
      ? "NULL"
      : `ROUND(SUM(CASE WHEN ${typeExpr}='${type}' THEN COALESCE(${perOrderCommission},0) ELSE 0 END),2)`;
  const byOriginAndType = (
    value: string,
    origin: "GO" | "STORE",
    type: string,
    round = true,
  ) => {
    const originCondition =
      origin === "GO" ? goOriginExpr : `NOT ${goOriginExpr}`;
    const expression = `SUM(CASE WHEN ${originCondition} AND ${typeExpr}='${type}' THEN COALESCE(${value},0) ELSE 0 END)`;
    return round ? `ROUND(${expression},2)` : expression;
  };
  const countDistinctByType = (type: string) =>
    `COUNT(DISTINCT CASE WHEN ${typeExpr}='${type}' THEN o.id END)`;
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT DATE(DATE_SUB(CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid'), INTERVAL WEEKDAY(CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid')) DAY)) AS week,
      s.id AS storeId, s.${quoteId(name)} AS name, COUNT(DISTINCT o.id) AS orders,
      ${subtotalExpr} AS subtotal, ${feeExpr} AS deliveryFee, ${goFeeExpr} AS goDeliveryRevenue,
      ${countDistinctByType("GO_RIDERS")} AS go,
      ${countDistinctByType("STORE_RIDERS")} AS store,
      ${countDistinctByType("PICKUP_IN_STORE")} AS pickup,
      ${subtotalValue ? sumByType(subtotalValue, "GO_RIDERS") : "NULL"} AS subtotalGo,
      ${subtotalValue ? sumByType(subtotalValue, "STORE_RIDERS") : "NULL"} AS subtotalStore,
      ${subtotalValue ? sumByType(subtotalValue, "PICKUP_IN_STORE") : "NULL"} AS subtotalPickup,
      ${commissionByType("GO_RIDERS")} AS commissionGo,
      ${commissionByType("STORE_RIDERS")} AS commissionStore,
      ${commissionByType("PICKUP_IN_STORE")} AS commissionPickup,
      ${byOriginAndType("1", "GO", "GO_RIDERS", false)} AS appGoOrders,
      ${byOriginAndType("1", "GO", "STORE_RIDERS", false)} AS appStoreOrders,
      ${byOriginAndType("1", "GO", "PICKUP_IN_STORE", false)} AS appPickupOrders,
      ${byOriginAndType("1", "STORE", "GO_RIDERS", false)} AS enteredGoOrders,
      ${byOriginAndType("1", "STORE", "STORE_RIDERS", false)} AS enteredStoreOrders,
      ${byOriginAndType("1", "STORE", "PICKUP_IN_STORE", false)} AS enteredPickupOrders,
      ${subtotalValue ? byOriginAndType(subtotalValue, "GO", "GO_RIDERS") : "NULL"} AS appGoSubtotal,
      ${subtotalValue ? byOriginAndType(subtotalValue, "GO", "STORE_RIDERS") : "NULL"} AS appStoreSubtotal,
      ${subtotalValue ? byOriginAndType(subtotalValue, "GO", "PICKUP_IN_STORE") : "NULL"} AS appPickupSubtotal,
      ${subtotalValue ? byOriginAndType(subtotalValue, "STORE", "GO_RIDERS") : "NULL"} AS enteredGoSubtotal,
      ${subtotalValue ? byOriginAndType(subtotalValue, "STORE", "STORE_RIDERS") : "NULL"} AS enteredStoreSubtotal,
      ${subtotalValue ? byOriginAndType(subtotalValue, "STORE", "PICKUP_IN_STORE") : "NULL"} AS enteredPickupSubtotal,
      ${perOrderCommission === "NULL" ? "NULL" : byOriginAndType(perOrderCommission, "GO", "GO_RIDERS")} AS appGoCommission,
      ${perOrderCommission === "NULL" ? "NULL" : byOriginAndType(perOrderCommission, "GO", "STORE_RIDERS")} AS appStoreCommission,
      ${perOrderCommission === "NULL" ? "NULL" : byOriginAndType(perOrderCommission, "GO", "PICKUP_IN_STORE")} AS appPickupCommission,
      ${perOrderCommission === "NULL" ? "NULL" : byOriginAndType(perOrderCommission, "STORE", "GO_RIDERS")} AS enteredGoCommission,
      ${perOrderCommission === "NULL" ? "NULL" : byOriginAndType(perOrderCommission, "STORE", "STORE_RIDERS")} AS enteredStoreCommission,
      ${perOrderCommission === "NULL" ? "NULL" : byOriginAndType(perOrderCommission, "STORE", "PICKUP_IN_STORE")} AS enteredPickupCommission,
      ${
        fee
          ? sumByType(
              oncePerOrderAmount(parts, `o.${quoteId(fee)}`),
              "STORE_RIDERS",
            )
          : "NULL"
      } AS storeDeliveryFee,
      ${rateReady ? "MAX(rt.storeFeeType)" : "NULL"} AS storeFeeType,
      ${rateReady ? "MAX(rt.managedByGoFee)" : "NULL"} AS managementRate,
      ${rateReady && has(schema, "rate", "deliveryGoFee") ? "MAX(rt.deliveryGoFee)" : "NULL"} AS deliveryGoRate,
      ${rateReady && has(schema, "rate", "deliveryStoreFee") ? "MAX(rt.deliveryStoreFee)" : "NULL"} AS deliveryStoreRate,
      ${rateReady && has(schema, "rate", "pickupInStoreFee") ? "MAX(rt.pickupInStoreFee)" : "NULL"} AS pickupRate,
      ${commissionExpr} AS commission, ${commercialExpr} AS commercialRevenueGO,
      NULL AS cashCollectedByGO, NULL AS costs
    FROM \`order\` o ${parts.storeJoin} ${rateJoin} ${issueJoin}
    WHERE o.${quoteId(parts.created)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.created)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
    GROUP BY week, s.id, s.${quoteId(name)} ORDER BY week DESC, orders DESC LIMIT 2000`,
    baseValues(config, filters, parts.cityClause),
  );
  return {
    source: "mysql-live",
    quality: {
      commission: rateReady
        ? "verified-origin-delivery-matrix-and-fee-type"
        : "unavailable-until-rate-columns-verified",
      orderLevelFees:
        "once-per-order-via-min-storeId-when-order_store-multiplies-rows",
      cash: "not-reconciled",
      costs: "not-sourced",
    },
    rows,
  };
}

/**
 * Agregado mensual ligero para visión anual (sin detalle horario ni por tienda).
 * Pensado para rangos largos (hasta ~366 días).
 */
export async function monthlyOverview(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  const subtotal = first(schema, "order", [
    "subtotal",
    "subTotal",
    "productsSubtotal",
  ]);
  const subtotalValue =
    parts.storeSubtotal ?? (subtotal ? `o.${quoteId(subtotal)}` : undefined);
  const fee = first(schema, "order", ["deliveryFee", "shippingFee"]);
  const deliveryType = first(schema, "order", ["deliveryType"]);
  const issueJoin =
    has(schema, "order", "issueId") && has(schema, "order_issue", "id")
      ? "LEFT JOIN `order_issue` oi ON oi.id = o.issueId"
      : "";
  const issueType =
    issueJoin && has(schema, "order_issue", "type") ? "oi.type" : "NULL";
  const rateReady =
    has(schema, "store", "rateId") &&
    has(schema, "order", "userId") &&
    has(schema, "order", "adminId") &&
    [
      "id",
      "storeFeeType",
      "managedByGoFee",
      "deliveryGoFee",
      "deliveryStoreFee",
      "pickupInStoreFee",
    ].every((column) => has(schema, "rate", column));
  const rateJoin = rateReady ? "LEFT JOIN `rate` rt ON rt.id = s.rateId" : "";
  const typeExpr = deliveryType ? `o.${quoteId(deliveryType)}` : "NULL";
  const goOriginExpr = "(o.userId IS NOT NULL OR o.adminId IS NOT NULL)";
  const selectedRate = rateReady
    ? `CASE
        WHEN ${goOriginExpr} AND ${typeExpr}='GO_RIDERS' THEN rt.managedByGoFee
        WHEN ${goOriginExpr} AND ${typeExpr}='STORE_RIDERS' THEN rt.deliveryStoreFee
        WHEN ${goOriginExpr} AND ${typeExpr}='PICKUP_IN_STORE' THEN rt.pickupInStoreFee
        WHEN NOT ${goOriginExpr} AND ${typeExpr}='GO_RIDERS' THEN rt.deliveryGoFee
        ELSE 0
      END`
    : "NULL";
  const perOrderCommission =
    rateReady && subtotalValue && deliveryType
      ? `CASE WHEN rt.storeFeeType='PERCENT' THEN COALESCE(${subtotalValue},0) * (${selectedRate}) / 100 WHEN rt.storeFeeType='FIXED' THEN (${selectedRate}) ELSE NULL END`
      : "NULL";
  const commissionExpr =
    perOrderCommission === "NULL"
      ? "NULL"
      : `ROUND(SUM(${perOrderCommission}),2)`;
  const goFeeCase =
    fee && deliveryType
      ? oncePerOrderAmount(
          parts,
          `CASE WHEN ${typeExpr}='GO_RIDERS' AND COALESCE(${issueType},'') <> 'GO' THEN COALESCE(o.${quoteId(fee)},0) ELSE 0 END`,
        )
      : "NULL";
  const goFeeExpr =
    goFeeCase === "NULL" ? "NULL" : `ROUND(SUM(${goFeeCase}),2)`;
  const commercialExpr =
    perOrderCommission !== "NULL" && goFeeCase !== "NULL"
      ? `ROUND(SUM((${perOrderCommission}) + (${goFeeCase})),2)`
      : commissionExpr === "NULL"
        ? "NULL"
        : commissionExpr;
  const localCreated = `CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid')`;
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT DATE_FORMAT(${localCreated}, '%Y-%m-01') AS month,
      COUNT(DISTINCT o.id) AS orders,
      COUNT(DISTINCT CASE WHEN ${typeExpr}='GO_RIDERS' THEN o.id END) AS goOrders,
      ${subtotalValue ? `ROUND(SUM(COALESCE(${subtotalValue},0)),2)` : "NULL"} AS subtotal,
      ${commissionExpr} AS commission,
      ${goFeeExpr} AS goDeliveryRevenue,
      ${commercialExpr} AS commercialRevenueGO
    FROM \`order\` o ${parts.storeJoin} ${rateJoin} ${issueJoin}
    WHERE o.${quoteId(parts.created)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.created)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
    GROUP BY month
    ORDER BY month`,
    baseValues(config, filters, parts.cityClause),
  );
  return {
    source: "mysql-live",
    grain: "month",
    quality: {
      commission: rateReady
        ? "verified-origin-delivery-matrix-and-fee-type"
        : "unavailable-until-rate-columns-verified",
      costs: "join-local-quadrants-and-fixed-expenses",
    },
    rows: rows.map((row) => ({
      month: String(row.month).slice(0, 10),
      orders: Number(row.orders),
      goOrders: Number(row.goOrders),
      subtotal: row.subtotal == null ? null : Number(row.subtotal),
      commission: row.commission == null ? null : Number(row.commission),
      goDeliveryRevenue:
        row.goDeliveryRevenue == null ? null : Number(row.goDeliveryRevenue),
      commercialRevenueGO:
        row.commercialRevenueGO == null
          ? null
          : Number(row.commercialRevenueGO),
    })),
  };
}

export async function ordersHourly(
  config: AppConfig,
  filters: Filters,
  timestamp: "created" | "eta" = "created",
  deliveryType?: "GO_RIDERS",
) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  const timestampColumn =
    timestamp === "eta"
      ? need(
          first(schema, "order", ["eta", "ETA"]),
          "No se ha verificado order.eta",
        )
      : parts.created;
  const storeJoin = has(schema, "order", "cityId") ? "" : parts.storeJoin;
  const deliveryTypeColumn = deliveryType
    ? need(
        first(schema, "order", ["deliveryType", "type"]),
        "No se ha verificado la modalidad de entrega",
      )
    : undefined;
  const deliveryTypeClause = deliveryTypeColumn
    ? `AND o.${quoteId(deliveryTypeColumn)} = ?`
    : "";
  const values = baseValues(config, filters, parts.cityClause);
  if (deliveryType) values.push(deliveryType);
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT DATE(CONVERT_TZ(o.${quoteId(timestampColumn)}, '+00:00', 'Europe/Madrid')) AS date,
      HOUR(CONVERT_TZ(o.${quoteId(timestampColumn)}, '+00:00', 'Europe/Madrid')) AS hour,
      COUNT(DISTINCT o.id) AS orders
    FROM \`order\` o ${storeJoin}
    WHERE o.${quoteId(timestampColumn)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(timestampColumn)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
      ${deliveryTypeClause}
    GROUP BY date, hour ORDER BY date, hour`,
    values,
  );
  return {
    source: "mysql-live",
    timezone: "Europe/Madrid",
    timestamp: `order.${timestampColumn}`,
    deliveryType: deliveryType ?? "ALL",
    rows,
  };
}

export async function ordersByHalfHour(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  const eta = need(first(schema, "order", ["eta", "ETA"]), "No se ha verificado order.eta");
  const deliveryType = need(first(schema, "order", ["deliveryType", "type"]), "No se ha verificado la modalidad de entrega");
  const localEta = `CONVERT_TZ(o.${quoteId(eta)}, '+00:00', 'Europe/Madrid')`;
  const rows = await select<RowDataPacket[]>(config, `
    SELECT DATE(${localEta}) AS date, HOUR(${localEta}) AS hour,
      FLOOR(MINUTE(${localEta}) / 30) * 30 AS minute, COUNT(DISTINCT o.id) AS orders
    FROM \`order\` o ${has(schema, "order", "cityId") ? "" : parts.storeJoin}
    WHERE o.${quoteId(parts.created)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.created)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
      AND o.${quoteId(deliveryType)} = 'GO_RIDERS' AND o.${quoteId(eta)} IS NOT NULL
    GROUP BY date, hour, minute ORDER BY date, hour, minute LIMIT 5000`,
    baseValues(config, filters, parts.cityClause));
  return { source: "mysql-live", basis: "eta", intervalMinutes: 30, rows };
}

/**
 * Operational demand used to allocate rider capacity to restaurants.
 * This endpoint is intentionally fixed to GO_RIDERS and ETA: callers cannot
 * select arbitrary columns or delivery modes.
 */
export async function goOrdersHourlyByStore(
  config: AppConfig,
  filters: Filters,
) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  const eta = need(
    first(schema, "order", ["eta", "ETA"]),
    "No se ha verificado order.eta",
  );
  const deliveryType = need(
    first(schema, "order", ["deliveryType", "type"]),
    "No se ha verificado la modalidad de entrega",
  );
  const values = baseValues(config, filters, parts.cityClause);
  values.push("GO_RIDERS");
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT DATE(CONVERT_TZ(o.${quoteId(eta)}, '+00:00', 'Europe/Madrid')) AS date,
      HOUR(CONVERT_TZ(o.${quoteId(eta)}, '+00:00', 'Europe/Madrid')) AS hour,
      s.id AS storeId, COUNT(DISTINCT o.id) AS orders
    FROM \`order\` o ${parts.storeJoin}
    WHERE o.${quoteId(eta)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(eta)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
      AND o.${quoteId(deliveryType)} = ?
    GROUP BY date, hour, s.id
    ORDER BY date, hour, s.id
    LIMIT 10000`,
    values,
  );
  return {
    source: "mysql-live",
    timezone: "Europe/Madrid",
    timestamp: `order.${eta}`,
    deliveryType: "GO_RIDERS",
    rows,
  };
}

export async function riderProductivity(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  if (
    !has(schema, "order", "deliveryId") ||
    !has(schema, "order_delivery", "riderId")
  )
    throw new RequestError(
      "No se ha verificado la relación pedido-repartidor",
      422,
    );
  const riderName = need(
    first(schema, "rider", ["name", "firstName"]),
    "No se ha verificado el nombre de rider",
  );
  const storeJoin = has(schema, "order", "cityId") ? "" : parts.storeJoin;
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT DATE(DATE_SUB(CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid'), INTERVAL WEEKDAY(CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid')) DAY)) AS weekStart,
      r.id AS riderId, r.${quoteId(riderName)} AS name, COUNT(DISTINCT o.id) AS orders,
      NULL AS workedHours, NULL AS ordersPerHour
    FROM \`order\` o ${storeJoin}
      JOIN \`order_delivery\` od ON od.id=o.deliveryId JOIN \`rider\` r ON r.id=od.riderId
    WHERE o.${quoteId(parts.created)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.created)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
    GROUP BY weekStart, r.id, r.${quoteId(riderName)} ORDER BY weekStart DESC, orders DESC LIMIT 1000`,
    baseValues(config, filters, parts.cityClause),
  );
  return {
    source: "mysql-live",
    quality: {
      workedHours: "not-sourced",
      productivity: "unavailable-without-hours",
    },
    rows,
  };
}

/** Pedidos GO_RIDERS con ETA local para cruzar plus de productividad por turno del cuadrante. */
export async function riderOrderEtas(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  if (
    !has(schema, "order", "deliveryId") ||
    !has(schema, "order_delivery", "riderId")
  )
    throw new RequestError(
      "No se ha verificado la relación pedido-repartidor",
      422,
    );
  const eta = need(
    first(schema, "order", ["eta", "ETA"]),
    "No se ha verificado order.eta",
  );
  const deliveryType = first(schema, "order", ["deliveryType"]);
  const storeJoin = has(schema, "order", "cityId") ? "" : parts.storeJoin;
  const typeClause = deliveryType
    ? `AND o.${quoteId(deliveryType)} = 'GO_RIDERS'`
    : "";
  const localEta = `CONVERT_TZ(o.${quoteId(eta)}, '+00:00', 'Europe/Madrid')`;
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT od.riderId AS riderId,
      DATE_FORMAT(${localEta}, '%Y-%m-%dT%H:%i:%s') AS etaLocal
    FROM \`order\` o ${storeJoin}
      JOIN \`order_delivery\` od ON od.id = o.deliveryId
    WHERE o.${quoteId(eta)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(eta)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks})
      ${parts.cityClause} ${typeClause}
      AND o.${quoteId(eta)} IS NOT NULL
      AND od.riderId IS NOT NULL
    ORDER BY od.riderId, ${localEta}
    LIMIT 50000`,
    baseValues(config, filters, parts.cityClause),
  );
  return {
    source: "mysql-live",
    basis: "eta",
    quality: {
      bonusRule: "per-FOOD-shift max(0, orders-11) × 0.40 EUR",
    },
    rows: rows.map((row) => ({
      riderId: Number(row.riderId),
      etaLocal: String(row.etaLocal),
    })),
  };
}

export async function issues(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  if (
    !has(schema, "order", "issueId") ||
    !has(schema, "order_issue", "id") ||
    !has(schema, "order_issue", "type")
  )
    throw new RequestError(
      "No se ha verificado la relación de incidencias",
      422,
    );
  const storeJoin = parts.storeJoin;
  const subtotal = first(schema, "order", ["subtotal", "subTotal", "productsSubtotal"]);
  const deliveryFee = first(schema, "order", ["deliveryFee", "shippingFee"]);
  const deliveryType = first(schema, "order", ["deliveryType"]);
  const paymentMethod = first(schema, "order", ["paymentMethod"]);
  const amount = has(schema, "order_issue", "amount") ? "oi.amount" : "NULL";
  const text = has(schema, "order_issue", "text") ? "oi.text" : "NULL";
  const relatedOrder = has(schema, "order_issue", "relatedOrderId") ? "oi.relatedOrderId" : "NULL";
  const rateReady = subtotal && deliveryType && has(schema, "store", "rateId") &&
    ["id", "storeFeeType", "managedByGoFee", "deliveryGoFee", "deliveryStoreFee", "pickupInStoreFee"]
      .every((column) => has(schema, "rate", column));
  const rateJoin = rateReady ? "LEFT JOIN `rate` rt ON rt.id=s.rateId" : "";
  const origin = "(o.userId IS NOT NULL OR o.adminId IS NOT NULL)";
  const type = deliveryType ? `o.${quoteId(deliveryType)}` : "NULL";
  const selectedRate = rateReady ? `CASE
    WHEN ${origin} AND ${type}='GO_RIDERS' THEN rt.managedByGoFee
    WHEN ${origin} AND ${type}='STORE_RIDERS' THEN rt.deliveryStoreFee
    WHEN ${origin} AND ${type}='PICKUP_IN_STORE' THEN rt.pickupInStoreFee
    WHEN NOT ${origin} AND ${type}='GO_RIDERS' THEN rt.deliveryGoFee ELSE 0 END` : "NULL";
  const commission = rateReady ? `ROUND(CASE WHEN rt.storeFeeType='PERCENT' THEN COALESCE(o.${quoteId(subtotal!)},0)*(${selectedRate})/100 WHEN rt.storeFeeType='FIXED' THEN (${selectedRate}) ELSE 0 END,2)` : "NULL";
  const rows = await select<RowDataPacket[]>(
    config,
    `
    SELECT o.id AS orderId, oi.id AS issueId,
      DATE(CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid')) AS date,
      s.id AS storeId, s.name AS storeName, oi.type AS responsible, ${text} AS description,
      ${amount} AS issueAmount, ${relatedOrder} AS relatedOrderId,
      ${subtotal ? `o.${quoteId(subtotal)}` : "NULL"} AS subtotal,
      ${deliveryFee ? `o.${quoteId(deliveryFee)}` : "NULL"} AS deliveryFee,
      ${type} AS deliveryType, ${paymentMethod ? `o.${quoteId(paymentMethod)}` : "NULL"} AS paymentMethod,
      ${commission} AS commission,
      ${deliveryFee && deliveryType ? `CASE WHEN oi.type='GO' AND ${type}='GO_RIDERS' THEN COALESCE(o.${quoteId(deliveryFee)},0) ELSE 0 END` : "NULL"} AS lostGoDeliveryRevenue
    FROM \`order\` o ${storeJoin} JOIN \`order_issue\` oi ON oi.id=o.issueId ${rateJoin}
    WHERE o.${quoteId(parts.created)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.created)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
    ORDER BY o.${quoteId(parts.created)} DESC LIMIT 1000`,
    baseValues(config, filters, parts.cityClause),
  );
  return {
    source: "mysql-live",
    quality: {
      amount: has(schema, "order_issue", "amount") ? "recorded-not-accounting-reconciled" : "unavailable",
      relatedOrder: "not-deduplicated",
      commission: rateReady ? "current-store-rate-matrix" : "unavailable",
    },
    rows,
  };
}

export async function cashActivity(config: AppConfig, filters: Filters) {
  const { schema } = await inspectSchema(config);
  const parts = orderParts(schema, config);
  const payment = need(first(schema, "order", ["paymentMethod"]), "No se ha verificado el método de pago");
  const total = first(schema, "order", ["total"]);
  const totalPaid = first(schema, "order", ["totalPaid"]);
  const subtotal = first(schema, "order", ["subtotal", "subTotal", "productsSubtotal"]);
  const deliveryFee = first(schema, "order", ["deliveryFee", "shippingFee"]);
  const deliveryType = first(schema, "order", ["deliveryType"]);
  const issueJoin = has(schema, "order", "issueId") && has(schema, "order_issue", "id")
    ? "LEFT JOIN `order_issue` oi ON oi.id=o.issueId" : "";
  const issueType = issueJoin && has(schema, "order_issue", "type") ? "oi.type" : "NULL";
  const rateReady = subtotal && deliveryType && has(schema, "store", "rateId") &&
    ["id", "storeFeeType", "managedByGoFee", "deliveryGoFee", "deliveryStoreFee", "pickupInStoreFee"]
      .every((column) => has(schema, "rate", column));
  const rateJoin = rateReady ? "LEFT JOIN `rate` rt ON rt.id=s.rateId" : "";
  const origin = "(o.userId IS NOT NULL OR o.adminId IS NOT NULL)";
  const type = deliveryType ? `o.${quoteId(deliveryType)}` : "NULL";
  const selectedRate = rateReady ? `CASE WHEN ${origin} AND ${type}='GO_RIDERS' THEN rt.managedByGoFee WHEN ${origin} AND ${type}='STORE_RIDERS' THEN rt.deliveryStoreFee WHEN ${origin} AND ${type}='PICKUP_IN_STORE' THEN rt.pickupInStoreFee WHEN NOT ${origin} AND ${type}='GO_RIDERS' THEN rt.deliveryGoFee ELSE 0 END` : "NULL";
  const commission = rateReady
    ? oncePerOrderAmount(
        parts,
        `CASE WHEN rt.storeFeeType='PERCENT' THEN COALESCE(o.${quoteId(subtotal!)},0)*(${selectedRate})/100 WHEN rt.storeFeeType='FIXED' THEN (${selectedRate}) ELSE 0 END`,
      )
    : "0";
  const goDeliveryCase =
    deliveryFee && deliveryType
      ? oncePerOrderAmount(
          parts,
          `CASE WHEN ${type}='GO_RIDERS' AND COALESCE(${issueType},'')<>'GO' THEN COALESCE(o.${quoteId(deliveryFee)},0) ELSE 0 END`,
        )
      : "NULL";
  const rows = await select<RowDataPacket[]>(config, `
    SELECT DATE(CONVERT_TZ(o.${quoteId(parts.created)}, '+00:00', 'Europe/Madrid')) AS date,
      COALESCE(o.${quoteId(payment)}, 'SIN_INFORMAR') AS paymentMethod, COUNT(DISTINCT o.id) AS orders,
      ${total ? `ROUND(SUM(${oncePerOrderAmount(parts, `COALESCE(o.${quoteId(total)},0)`)}),2)` : "NULL"} AS orderTotal,
      ${totalPaid ? `ROUND(SUM(${oncePerOrderAmount(parts, `COALESCE(o.${quoteId(totalPaid)},0)`)}),2)` : "NULL"} AS totalPaid,
      ROUND(SUM(${commission}),2) AS commission,
      ${goDeliveryCase === "NULL" ? "NULL" : `ROUND(SUM(${goDeliveryCase}),2)`} AS goDeliveryRevenue
    FROM \`order\` o ${parts.storeJoin} ${rateJoin} ${issueJoin}
    WHERE o.${quoteId(parts.created)} >= CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.created)} < CONVERT_TZ(?, 'Europe/Madrid', '+00:00')
      AND o.${quoteId(parts.status)} IN (${parts.statusMarks}) ${parts.cityClause}
    GROUP BY date, paymentMethod ORDER BY date, paymentMethod LIMIT 2000`,
    baseValues(config, filters, parts.cityClause));
  return { source: "mysql-live", quality: {
    totalPaid: totalPaid ? "database-recorded-not-bank-reconciled" : "unavailable",
    payInStore: "collected-by-store-commission-receivable",
  }, rows };
}

export async function quality(config: AppConfig) {
  const inspected = await inspectSchema(config);
  const assessment = dataQuality(inspected.schema);
  return {
    source: "information-schema",
    inspectedAt: new Date(inspected.at).toISOString(),
    tables: Object.fromEntries(
      Object.entries(inspected.schema).map(([table, columns]) => [
        table,
        { present: true, columns: [...columns] },
      ]),
    ),
    indexes: inspected.indexes.map((row) => ({
      table: row.TABLE_NAME,
      name: row.INDEX_NAME,
      column: row.COLUMN_NAME,
      unique: row.NON_UNIQUE === 0,
    })),
    ...assessment,
    completedStatusesConfigured: config.completedStatuses.length > 0,
    limitations: [
      "La comisión cruza origen (GO por userId/adminId; tienda si ambos son NULL) con modalidad de entrega y aplica storeFeeType",
      "La relación store.rateId refleja la tarifa actualmente asociada; MySQL no aporta un snapshot de tarifa dentro del pedido",
      "La caja y los costes no se infieren de pedidos",
    ],
  };
}

export async function orderStatusInventory(config: AppConfig) {
  const { schema } = await inspectSchema(config);
  const status = need(
    first(schema, "order", ["status", "state"]),
    "No se ha verificado el estado de order",
  );
  const rows = await select<RowDataPacket[]>(
    config,
    `SELECT ${quoteId(status)} AS status, COUNT(*) AS orders FROM \`order\` GROUP BY ${quoteId(status)} ORDER BY orders DESC LIMIT 50`,
  );
  return { source: "mysql-live", purpose: "diagnostic-only", rows };
}
