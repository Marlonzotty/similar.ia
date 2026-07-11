import type { FastifyInstance } from "fastify";
import { queryDatabase } from "../../db/client";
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
    try {
      await queryDatabase("SELECT 1");
      return {
        status: "ready",
        checks: {
          database: "ok",
          config: "ok"
        },
        timestamp: new Date().toISOString()
      };
    } catch {
      return reply.code(503).send({
        status: "not_ready",
        checks: {
          database: "failed",
          config: "ok"
        },
        timestamp: new Date().toISOString()
      });
    }
  });

  app.get("/api/v1/metrics", async () => {
    return getMetricsSnapshot();
  });
}
