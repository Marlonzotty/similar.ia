import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getActorFromRequest } from "../auth/plugin";
import { CreditGrantError, getCreditBalance, grantCredits, lookupCreditAccount, grantAccountCredits } from "./repository";
import { env } from "../../config/env";

const grantSchema = z.object({
  amount: z.number().int().positive().max(100000),
  description: z.string().trim().max(300).optional()
});

const emailSchema = z.string().trim().toLowerCase().max(190).email();
const accountSchema = z.object({ accountId: z.string().uuid(), email: emailSchema }).strict();
const accountGrantSchema = accountSchema.extend({
  amount: z.number().int().positive().max(100000),
  expectedBalance: z.number().int().min(0).max(2147483647),
  operationId: z.string().uuid(),
  reason: z.string().trim().min(3).max(200)
}).strict();

export async function registerCreditRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/me/credits",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer", "client"] }) },
    async (request) => {
      const actor = getActorFromRequest(request);
      return { balance: await getCreditBalance(actor.id, actor.role === "client" ? 0 : 0) };
    }
  );

  // Use POST for exact email lookup so the address is not in URL/access logs.
  app.post("/api/v1/admin/credits/lookup", { preHandler: app.requireRole({ allow: ["admin"] }) }, async (request, reply) => {
    const { email } = z.object({ email: emailSchema }).strict().parse(request.body ?? {});
    const account = await lookupCreditAccount(email);
    if (!account) return reply.code(404).send({ message: "Conta não encontrada." });
    return { account, verificationRequired: env.EMAIL_VERIFICATION_ENABLED };
  });
  app.post("/api/v1/admin/credits/grant", { preHandler: app.requireRole({ allow: ["admin"] }) }, async (request, reply) => {
    const input = accountGrantSchema.parse(request.body ?? {});
    try {
      const result = await grantAccountCredits({ ...input, actorId: getActorFromRequest(request).id, requireVerified: env.EMAIL_VERIFICATION_ENABLED });
      request.log.info({ event: "credits.admin.grant", operationId: input.operationId, actorUserId: getActorFromRequest(request).id, amount: input.amount, replayed: result.replayed }, "Administrative credit grant");
      return result;
    } catch (error) {
      if (error instanceof CreditGrantError) return reply.code(error.statusCode).send({ message: error.message });
      throw error;
    }
  });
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
