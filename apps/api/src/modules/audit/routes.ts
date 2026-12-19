import type { FastifyInstance } from "fastify";
import { listAuditLogs } from "./store";

export async function registerAuditRoutes(app: FastifyInstance) {
  app.get("/api/v1/admin/audit", { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) }, async () => {
    return {
      items: await listAuditLogs()
    };
  });
}
