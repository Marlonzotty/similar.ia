import type { FastifyInstance } from "fastify";
import { queryDatabase } from "../../db/client";
import { env } from "../../config/env";
import { verifyCrmDeadlineColumns } from "../crm/repository";
import { getMetricsSnapshot } from "../../observability/metrics";

export async function registerHealthRoutes(app: FastifyInstance) {
  app.get("/api/v1/health", async () => {
    return {
      status: "ok",
      service: "similiaria-api",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime())
    };
  });

  app.get("/api/v1/readiness", async (_request, reply) => {
    let databaseOk = false;
    const checkCrmSchema = env.crmEnabled && env.CRM_STORE === "database";
    try {
      await queryDatabase("SELECT 1");
      databaseOk = true;
      if (checkCrmSchema) await verifyCrmDeadlineColumns();
      return {
        status: "ready",
        checks: {
          database: "ok",
          config: "ok",
          ...(checkCrmSchema ? { crmSchema: "ok" } : {})
        },
        timestamp: new Date().toISOString()
      };
    } catch {
      return reply.code(503).send({
        status: "not_ready",
        checks: {
          database: databaseOk ? "ok" : "failed",
          config: "ok",
          ...(checkCrmSchema ? { crmSchema: databaseOk ? "failed" : "unknown" } : {})
        },
        timestamp: new Date().toISOString()
      });
    }
  });

  app.get("/api/v1/metrics", async () => {
    return getMetricsSnapshot();
  });
}
