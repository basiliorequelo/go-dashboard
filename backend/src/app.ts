import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { AppConfig } from "./config.js";
import { safeDbTarget, select } from "./db.js";
import {
  issues,
  cashActivity,
  goOrdersHourlyByStore,
  listStores,
  monthlyOverview,
  orderStatusInventory,
  ordersHourly,
  ordersByHalfHour,
  quality,
  riderOrderEtas,
  riderProductivity,
  weeklyStores,
} from "./repository.js";
import { cityId, dateRange, paging, RequestError } from "./validation.js";
import { deleteQuadrant, listQuadrants, saveQuadrant } from "./quadrants.js";
import {
  loadFixedExpenses,
  saveFixedExpenses,
} from "./fixed-expenses.js";

function audit(req: Request, startedAt: number, status: number, rows?: number) {
  console.info(
    JSON.stringify({
      event: "api_read",
      route: req.route?.path ?? req.path,
      method: req.method,
      status,
      durationMs: Date.now() - startedAt,
      rows,
    }),
  );
}

export function createApp(config: AppConfig) {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: [
        /^http:\/\/localhost(?::\d+)?$/,
        /\.up\.railway\.app$/,
      ],
      credentials: false,
    }),
  );
  app.use(express.json({ limit: "64kb" }));
  app.get("/health", (_req, res) => {
    res.status(200).json({ ok: true, mode: config.demoMode ? "demo" : "live" });
  });
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: config.rateLimitPerMinute,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Demasiadas consultas en un minuto; espera unos segundos y vuelve a intentarlo." },
    }),
  );
  app.use("/api", (req, res, next) => {
    const authorization = req.headers.authorization ?? "";
    const supplied = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";
    const a = Buffer.from(supplied),
      b = Buffer.from(config.token);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b))
      return res.status(401).json({ error: "Unauthorized" });
    next();
  });

  const run =
    (handler: (req: Request) => Promise<unknown>) =>
    async (req: Request, res: Response, next: NextFunction) => {
      const started = Date.now();
      try {
        const body = await handler(req);
        const count =
          body &&
          typeof body === "object" &&
          "rows" in body &&
          Array.isArray((body as { rows: unknown[] }).rows)
            ? (body as { rows: unknown[] }).rows.length
            : undefined;
        audit(req, started, 200, count);
        res.json(body);
      } catch (error) {
        audit(req, started, error instanceof RequestError ? error.status : 503);
        next(error);
      }
    };

  app.get("/api/health", (_req, res) =>
    res.json({
      ok: true,
      mode: config.demoMode ? "demo" : "live",
      databaseChecked: false,
    }),
  );
  app.get("/api/status", (_req, res) =>
    res.json({
      mode: config.demoMode ? "demo" : "live",
      dataset: config.demoMode
        ? "Histórico local etiquetado"
        : "MySQL AWS solo lectura",
    }),
  );
  app.get(
    "/api/db/check",
    run(async () => {
      if (config.demoMode)
        return {
          connected: false,
          reason: "Modo demo; conexión no habilitada",
        };
      const rows = await select(config, "SELECT 1 AS ok");
      return {
        connected: true,
        readOnlyCredentialsRequired: true,
        target: safeDbTarget(config),
        rows,
      };
    }),
  );
  app.get(
    "/api/data-quality",
    run(async () =>
      config.demoMode
        ? {
            source: "demo",
            ready: false,
            limitations: ["MySQL no inspeccionado en modo demo"],
          }
        : quality(config),
    ),
  );
  app.get(
    "/api/data-quality/order-statuses",
    run(async () => {
      if (config.demoMode)
        throw new RequestError(
          "Estados reales no disponibles en modo demo",
          409,
        );
      return orderStatusInventory(config);
    }),
  );
  app.get(
    "/api/stores",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError("Listado real no disponible en modo demo", 409);
      return listStores(config, {
        ...paging(req.query),
        cityId: cityId(req.query),
        from: "",
        to: "",
      });
    }),
  );
  app.get(
    "/api/stores/weekly",
    run(async (req) => {
      if (config.demoMode) {
        const file = path.resolve(process.cwd(), "../data/demo-history.json");
        return {
          source: "historic-demo",
          rows: JSON.parse(fs.readFileSync(file, "utf8")),
        };
      }
      return weeklyStores(config, {
        ...dateRange(req.query, config.maxRangeDays),
        cityId: cityId(req.query),
      });
    }),
  );
  app.get(
    "/api/overview/monthly",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError(
          "Visión anual no disponible en modo demo",
          409,
        );
      // Hasta 366 días: agregado mensual, no detalle horario.
      return monthlyOverview(config, {
        ...dateRange(req.query, 366),
        cityId: cityId(req.query),
      });
    }),
  );
  app.get(
    "/api/orders/hourly",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError(
          "Pedidos reales no disponibles en modo demo",
          409,
        );
      const timestamp = req.query.timestamp ?? "created";
      if (timestamp !== "created" && timestamp !== "eta")
        throw new RequestError("Referencia horaria no válida", 400);
      const deliveryType = req.query.deliveryType;
      if (deliveryType !== undefined && deliveryType !== "GO_RIDERS")
        throw new RequestError("Modalidad de entrega no válida", 400);
      return ordersHourly(
        config,
        {
          ...dateRange(req.query, config.maxRangeDays),
          cityId: cityId(req.query),
        },
        timestamp,
        deliveryType,
      );
    }),
  );
  app.get(
    "/api/orders/hourly-by-store",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError(
          "Pedidos reales no disponibles en modo demo",
          409,
        );
      return goOrdersHourlyByStore(config, {
        ...dateRange(req.query, config.maxRangeDays),
        cityId: cityId(req.query),
      });
    }),
  );
  app.get(
    "/api/orders/half-hour",
    run(async (req) => ordersByHalfHour(config, {
      ...dateRange(req.query, config.maxRangeDays),
      cityId: cityId(req.query),
    })),
  );
  app.get(
    "/api/riders/productivity",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError(
          "Productividad real no disponible en modo demo",
          409,
        );
      return riderProductivity(config, {
        ...dateRange(req.query, config.maxRangeDays),
        cityId: cityId(req.query),
      });
    }),
  );
  app.get(
    "/api/riders/order-etas",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError(
          "Pedidos por ETA no disponibles en modo demo",
          409,
        );
      return riderOrderEtas(config, {
        ...dateRange(req.query, config.maxRangeDays),
        cityId: cityId(req.query),
      });
    }),
  );
  app.get(
    "/api/issues",
    run(async (req) => {
      if (config.demoMode)
        throw new RequestError(
          "Incidencias reales no disponibles en modo demo",
          409,
        );
      return issues(config, {
        ...dateRange(req.query, config.maxRangeDays),
        ...paging(req.query),
        cityId: cityId(req.query),
      });
    }),
  );
  app.get(
    "/api/cash/activity",
    run(async (req) => cashActivity(config, {
      ...dateRange(req.query, config.maxRangeDays),
      cityId: cityId(req.query),
    })),
  );
  app.get(
    "/api/fixed-expenses",
    run(async () => loadFixedExpenses()),
  );
  app.put(
    "/api/fixed-expenses",
    run(async (req) => saveFixedExpenses(req.body)),
  );
  app.get(
    "/api/quadrants",
    run(async (req) => listQuadrants(req.query.include === "full")),
  );
  app.put(
    "/api/quadrants/:year/:week",
    run(async (req) => {
      const year = Number(req.params.year),
        week = Number(req.params.week);
      if (!Number.isInteger(year) || !Number.isInteger(week))
        throw new RequestError("Año o semana no válidos", 400);
      return saveQuadrant(req.body, year, week);
    }),
  );
  app.delete(
    "/api/quadrants/:year/:week",
    run(async (req) => {
      const year = Number(req.params.year),
        week = Number(req.params.week);
      if (!Number.isInteger(year) || !Number.isInteger(week))
        throw new RequestError("Año o semana no válidos", 400);
      return deleteQuadrant(year, week);
    }),
  );

  const staticDir = process.env.STATIC_DIR
    ? path.resolve(process.env.STATIC_DIR)
    : path.resolve(process.cwd(), "../frontend/dist");
  if (fs.existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, fallthrough: true }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (error instanceof RequestError)
        return res.status(error.status).json({ error: error.message });
      console.error(
        JSON.stringify({
          event: "api_error",
          error: error instanceof Error ? error.name : "UnknownError",
        }),
      );
      res
        .status(503)
        .json({ error: "No se pudo completar la consulta de solo lectura" });
    },
  );
  return app;
}
