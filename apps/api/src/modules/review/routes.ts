import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { reviewDecisionSchema } from "../reports/schemas";
import { transitionReportService } from "../reports/service";
import { publishEligibleImportedReport } from "../ingestion/import-auto-publication";
import { getActorFromRequest } from "../auth/plugin";

export async function registerReviewRoutes(app: FastifyInstance) {
  app.post(
    "/api/v1/admin/reports/:id/submit-review",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = reviewDecisionSchema.parse(request.body ?? {});
      const result = await transitionReportService(params.id, "submit_review", actor, body.note);

      if (result.kind === "not_found") {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (result.kind === "invalid") {
        return reply.code(409).send({ message: result.reason });
      }

      return { status: result.report.status };
    }
  );

  app.post(
    "/api/v1/admin/reports/:id/request-complement",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = reviewDecisionSchema.parse(request.body ?? {});
      const result = await transitionReportService(
        params.id,
        "request_complement",
        actor,
        body.reason ?? body.note
      );

      if (result.kind === "not_found") {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (result.kind === "invalid") {
        return reply.code(409).send({ message: result.reason });
      }

      return { status: result.report.status };
    }
  );

  app.post(
    "/api/v1/admin/reports/:id/approve",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = reviewDecisionSchema.parse(request.body ?? {});
      const result = await transitionReportService(params.id, "approve", actor, body.note);

      if (result.kind === "not_found") {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (result.kind === "invalid") {
        return reply.code(409).send({ message: result.reason });
      }

      const published=await publishEligibleImportedReport(result.report);
      return { status: published?.status ?? result.report.status };
    }
  );

  app.post(
    "/api/v1/admin/reports/:id/reject",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = reviewDecisionSchema.parse(request.body ?? {});
      const result = await transitionReportService(params.id, "reject", actor, body.reason ?? body.note);

      if (result.kind === "not_found") {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (result.kind === "invalid") {
        return reply.code(409).send({ message: result.reason });
      }

      return { status: result.report.status };
    }
  );

  app.post(
    "/api/v1/admin/reports/:id/publish",
    { preHandler: app.requireRole({ allow: ["admin"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const body = reviewDecisionSchema.parse(request.body ?? {});
      const result = await transitionReportService(params.id, "publish", actor, body.note);

      if (result.kind === "not_found") {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (result.kind === "invalid") {
        return reply.code(409).send({ message: result.reason });
      }

      return {
        status: result.report.status,
        publishedAt: result.report.publishedAt
      };
    }
  );
}
