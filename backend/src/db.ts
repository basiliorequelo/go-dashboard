import fs from "node:fs";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import type { AppConfig } from "./config.js";

let pool: Pool | undefined;
let timeoutMs = 8000;

export function getPool(config: AppConfig) {
  if (!config.database)
    throw new Error("MySQL no está habilitado en modo demo");
  if (!pool) {
    timeoutMs = config.database.queryTimeoutMs;
    pool = mysql.createPool({
      host: config.database.host,
      port: config.database.port,
      user: config.database.user,
      password: config.database.password,
      database: config.database.database,
      ssl: {
        ca: fs.readFileSync(config.database.sslCaPath, "utf8"),
        rejectUnauthorized: true,
      },
      connectionLimit: config.database.connectionLimit,
      connectTimeout: config.database.connectTimeoutMs,
      multipleStatements: false,
      timezone: "Z",
      charset: "utf8mb4",
      enableKeepAlive: true,
    });
    pool.on("connection", (connection) => {
      const callbackConnection = connection as unknown as {
        query(sql: string, callback: (error: Error | null) => void): void;
      };
      callbackConnection.query("SET SESSION TRANSACTION READ ONLY", (error) => {
        if (error)
          console.warn(
            JSON.stringify({
              event: "mysql_read_only_session",
              result: "unsupported",
            }),
          );
      });
    });
  }
  return pool;
}

export async function select<T extends RowDataPacket[]>(
  config: AppConfig,
  sql: string,
  values: unknown[] = [],
) {
  if (!/^\s*(SELECT|SHOW)\b/i.test(sql) || /;\s*\S/.test(sql))
    throw new Error("Solo se permiten consultas SELECT/SHOW simples");
  const [rows] = await getPool(config).query<T>({
    sql,
    timeout: timeoutMs,
    values,
  });
  return rows;
}

export async function closePool() {
  if (pool) await pool.end();
  pool = undefined;
}

export function safeDbTarget(config: AppConfig) {
  if (!config.database) return null;
  const parts = config.database.host.split(".");
  return {
    host: parts.length > 2 ? `***.${parts.slice(-3).join(".")}` : "***",
    port: config.database.port,
    database: config.database.database,
  };
}
