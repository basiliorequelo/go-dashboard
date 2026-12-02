import fs from "node:fs";
import path from "node:path";

export type AppConfig = ReturnType<typeof loadConfig>;

function integer(name: string, fallback: number, min: number, max: number) {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} debe ser un entero entre ${min} y ${max}`);
  }
  return value;
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta ${name}`);
  return value;
}

export function loadConfig() {
  const demoMode = process.env.DEMO_MODE !== "false";
  const token = required("APP_TOKEN");
  if (token.includes("REEMPLAZAR") || token.length < 32) {
    throw new Error(
      "APP_TOKEN debe ser un secreto aleatorio de al menos 32 caracteres",
    );
  }

  const database = demoMode
    ? null
    : {
        host: required("DB_HOST"),
        port: integer("DB_PORT", 3306, 1, 65535),
        user: required("DB_USER"),
        password: required("DB_PASSWORD"),
        database: required("DB_NAME"),
        sslCaPath: path.resolve(required("DB_SSL_CA_PATH")),
        connectionLimit: integer("DB_POOL_LIMIT", 2, 1, 2),
        connectTimeoutMs: integer("DB_CONNECT_TIMEOUT_MS", 4000, 1000, 15000),
        queryTimeoutMs: integer("DB_QUERY_TIMEOUT_MS", 8000, 1000, 30000),
      };

  if (database && !fs.existsSync(database.sslCaPath)) {
    throw new Error("DB_SSL_CA_PATH no existe");
  }

  return {
    port: integer("PORT", 3001, 1, 65535),
    token,
    demoMode,
    rateLimitPerMinute: integer("RATE_LIMIT_PER_MINUTE", 300, 30, 3000),
    maxRangeDays: integer("MAX_RANGE_DAYS", 93, 1, 366),
    completedStatuses: (process.env.DB_COMPLETED_STATUSES ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    database,
  };
}
