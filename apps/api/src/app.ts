import Fastify from "fastify";
import { ZodError } from "zod";
import { env } from "./config/env";
import { registerAuthPlugin } from "./modules/auth/plugin";
import { registerAuthRoutes } from "./modules/auth/routes";
import { registerAuditRoutes } from "./modules/audit/routes";
import { registerFileRoutes } from "./modules/files/routes";
import { registerHealthRoutes } from "./modules/health/routes";
import { registerImportRoutes } from "./modules/ingestion/import-routes";
import { registerIngestionRoutes } from "./modules/ingestion/routes";
import { registerCreditRoutes } from "./modules/credits/routes";
import { registerReelAiRoutes } from "./modules/crm/reels-ai";
import { registerCrmRoutes } from "./modules/crm/routes";
import { registerReportRoutes } from "./modules/reports/routes";
import { registerReviewRoutes } from "./modules/review/routes";
import { registerSearchRoutes } from "./modules/search/routes";
import { recordHttpRequest } from "./observability/metrics";

export function createApp() {
  const app = Fastify({
    bodyLimit: 22 * 1024 * 1024,
    logger: {
      level: env.NODE_ENV === "production" ? "info" : "debug",
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", "headers.authorization", "headers.cookie"],
        remove: true
      }
    },
    genReqId: () => crypto.randomUUID()
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        message: "Validation failed",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    app.log.error(error);

    const errorWithStatus = typeof error === "object" && error !== null && "statusCode" in error
      ? (error as { statusCode?: unknown })
      : null;
    const statusCode = typeof errorWithStatus?.statusCode === "number" && errorWithStatus.statusCode >= 400 && errorWithStatus.statusCode < 500
      ? errorWithStatus.statusCode
      : 500;

    return reply.code(statusCode).send({
      message: statusCode < 500 && error instanceof Error ? error.message : "Internal server error"
    });
  });

  app.addHook("onRequest", async (request, reply) => {
    request.log = request.log.child({
      requestId: request.id,
      route: request.routeOptions.url
    });
    request.headers["x-request-started-at"] = String(Date.now());
    reply.header("access-control-allow-origin", env.CORS_ORIGIN);
    reply.header("access-control-allow-credentials", "true");
    reply.header("access-control-allow-methods", "GET,POST,PATCH,OPTIONS");
    reply.header("access-control-allow-headers", "Content-Type, Authorization");
    reply.header("vary", "Origin");

    if (request.method === "OPTIONS") {
      return reply.code(204).send();
    }
  });

  app.addHook("onResponse", async (request, reply) => {
    const startedAt = Number(request.headers["x-request-started-at"] ?? Date.now());
    const durationMs = Date.now() - startedAt;
    const route = request.routeOptions.url ?? request.url;

    recordHttpRequest({
      method: request.method,
      route,
      statusCode: reply.statusCode,
      durationMs
    });

    request.log.info(
      {
        event: "http.request.completed",
        method: request.method,
        route,
        statusCode: reply.statusCode,
        durationMs
      },
      "Request completed"
    );
  });

  registerAuthPlugin(app);
  app.register(registerHealthRoutes);
  app.register(registerAuthRoutes);
  app.register(registerReportRoutes);
  app.register(registerFileRoutes);
  app.register(registerReviewRoutes);
  app.register(registerSearchRoutes);
  app.register(registerAuditRoutes);
  app.register(registerIngestionRoutes);
  app.register(registerImportRoutes);
  app.register(registerCreditRoutes);
  if (env.crmEnabled) { app.register(registerCrmRoutes); app.register(registerReelAiRoutes); }

  return app;
}
