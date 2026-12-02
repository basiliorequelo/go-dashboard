import type { RowDataPacket } from "mysql2";
import type { AppConfig } from "./config.js";
import { select } from "./db.js";

export const REQUIRED_TABLES = [
  "order",
  "order_store",
  "store",
  "rate",
  "order_delivery",
  "rider",
  "order_issue",
] as const;
export type RequiredTable = (typeof REQUIRED_TABLES)[number];
export type SchemaMap = Record<string, Set<string>>;

type ColumnRow = RowDataPacket & {
  TABLE_NAME: string;
  COLUMN_NAME: string;
  DATA_TYPE: string;
  COLUMN_KEY: string;
};
type IndexRow = RowDataPacket & {
  TABLE_NAME: string;
  INDEX_NAME: string;
  COLUMN_NAME: string;
  NON_UNIQUE: number;
};

let cache:
  | { at: number; schema: SchemaMap; columns: ColumnRow[]; indexes: IndexRow[] }
  | undefined;

export async function inspectSchema(config: AppConfig, refresh = false) {
  if (!refresh && cache && Date.now() - cache.at < 300_000) return cache;
  const placeholders = REQUIRED_TABLES.map(() => "?").join(",");
  const columns = await select<ColumnRow[]>(
    config,
    `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_KEY FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (${placeholders}) ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    [config.database!.database, ...REQUIRED_TABLES],
  );
  const indexes = await select<IndexRow[]>(
    config,
    `SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (${placeholders}) ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
    [config.database!.database, ...REQUIRED_TABLES],
  );
  const schema: SchemaMap = {};
  for (const row of columns)
    (schema[row.TABLE_NAME] ??= new Set()).add(row.COLUMN_NAME);
  cache = { at: Date.now(), schema, columns, indexes };
  return cache;
}

export function has(schema: SchemaMap, table: string, column: string) {
  return schema[table]?.has(column) === true;
}

export function first(schema: SchemaMap, table: string, candidates: string[]) {
  return candidates.find((column) => has(schema, table, column));
}

export function quoteId(value: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value))
    throw new Error("Identificador SQL no válido");
  return `\`${value}\``;
}

export function dataQuality(schema: SchemaMap) {
  const checks = {
    orderStore:
      has(schema, "order", "storeId") || has(schema, "order_store", "orderId"),
    storeRate: has(schema, "store", "rateId") && has(schema, "rate", "id"),
    orderIssue:
      has(schema, "order", "issueId") &&
      has(schema, "order_issue", "id") &&
      has(schema, "order_issue", "type"),
    orderDelivery:
      has(schema, "order", "deliveryId") && has(schema, "order_delivery", "id"),
    deliveryRider:
      has(schema, "order_delivery", "riderId") && has(schema, "rider", "id"),
    timezoneSource: Boolean(first(schema, "order", ["created", "createdAt"])),
    completedStatus: Boolean(first(schema, "order", ["status", "state"])),
    subtotal: Boolean(
      first(schema, "order", ["subtotal", "subTotal", "productsSubtotal"]),
    ),
    deliveryFee: Boolean(
      first(schema, "order", ["deliveryFee", "shippingFee"]),
    ),
    deliveryType:
      Boolean(first(schema, "order", ["deliveryType", "type"])) ||
      has(schema, "order_delivery", "type"),
  };
  return { checks, ready: Object.values(checks).every(Boolean) };
}
