import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getActorFromRequest } from "../auth/plugin";
import { getSearchFiltersService, searchReportsService } from "./service";
import { incrementMetric } from "../../observability/metrics";

const searchFiltersSchema = z.object({
  cnaeCodes: z.array(z.string()).optional(),
  cboCodes: z.array(z.string()).optional(),
  stateCodes: z.array(z.string()).optional(),
  years: z.array(z.number().int()).optional(),
  harmfulAgentIds: z.array(z.string()).optional(),
  documentTypes: z.array(z.string()).optional(),
  thesisTypes: z.array(z.string()).optional()
});

const searchRequestSchema = z.object({
  query: z.string().optional().default(""),
  filters: searchFiltersSchema.optional().default({}),
  page: z.number().int().min(1).optional().default(1),
  pageSize: z.number().int().min(1).max(50).optional().default(10)
});

export async function registerSearchRoutes(app: FastifyInstance) {
  app.post(
    "/api/v1/search",
    { preHandler: app.requireRole({ allow: ["client", "reviewer", "admin"] }) },
    async (request) => {
      const actor = getActorFromRequest(request);
      const input = searchRequestSchema.parse(request.body ?? {});
      const response = await searchReportsService(input, actor);

      incrementMetric("search.executed");

      if (response.pagination.total === 0) {
        incrementMetric("search.zero_results");
      }

      request.log.info(
        {
          event: response.pagination.total === 0 ? "search.zero_results" : "search.executed",
          actorUserId: actor.id,
          role: actor.role,
          total: response.pagination.total,
          queryLength: input.query.length,
          strategy: response.strategy
        },
        "Search executed"
      );

      return response;
    }
  );

  app.get(
    "/api/v1/search/filters",
    { preHandler: app.requireRole({ allow: ["client", "reviewer", "admin"] }) },
    async (request) => {
      const actor = getActorFromRequest(request);
      return getSearchFiltersService(actor);
    }
  );
}
