import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getActorFromRequest } from "../auth/plugin";
import { getCreditBalance, grantCredits } from "./repository";

const grantSchema = z.object({
  amount: z.number().int().positive().max(100000),
  description: z.string().trim().max(300).optional()
});

export async function registerCreditRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/me/credits",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer", "client"] }) },
    async (request) => {
      const actor = getActorFromRequest(request);
      return { balance: await getCreditBalance(actor.id, actor.role === "client" ? 0 : 0) };
    }
  );

  app.post(
    "/api/v1/admin/users/:id/credits",
    { preHandler: app.requireRole({ allow: ["admin"] }) },
    async (request) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const input = grantSchema.parse(request.body ?? {});
      return grantCredits(id, input.amount, input.description ?? "Créditos concedidos pelo Admin");
    }
  );
}
