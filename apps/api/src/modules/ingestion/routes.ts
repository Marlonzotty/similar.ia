import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getActorFromRequest } from "../auth/plugin";
import { getPdfStream } from "../files/object-storage";
import { approveRawLaud, getIngestionStatus, getRawLaudDetail, getRawLaudFile, linkRawLaudToCommercialReport, listRawLauds } from "./repository";

export async function registerIngestionRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/admin/ingestion/status",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async () => getIngestionStatus()
  );

  app.get(
    "/api/v1/admin/raw-reports",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer", "client"] }) },
    async (request) => {
      const query = z
        .object({
          query: z.string().max(300).optional().default(""),
          page: z.coerce.number().int().min(1).optional().default(1),
          pageSize: z.coerce.number().int().min(1).max(50).optional().default(20)
        })
        .parse(request.query);
      return listRawLauds({ ...query, role: request.currentUser!.role });
    }
  );

  app.get(
    "/api/v1/admin/raw-reports/:id",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer", "client"] }) },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const report = await getRawLaudDetail(id);
      if (report && request.currentUser?.role !== "admin" && report.approval_status !== "approved") {
        return reply.code(404).send({ message: "Raw report not found" });
      }
      return report ?? reply.code(404).send({ message: "Raw report not found" });
    }
  );

  app.get(
    "/api/v1/admin/raw-reports/:id/file",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer", "client"] }) },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const file = await getRawLaudFile(id, request.currentUser!.role);
      if (!file) {
        return reply.code(404).send({ message: "Raw report not found" });
      }

      const safeFilename = file.filename.replace(/[\r\n"]/gu, "_");
      return reply
        .header("content-type", "application/pdf")
        .header("content-disposition", `inline; filename="${safeFilename}"`)
        .send(await getPdfStream(file.path));
    }
  );

  app.post(
    "/api/v1/admin/raw-reports/:id/link-commercial-report",
    { preHandler: app.requireRole({ allow: ["admin"] }) },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const { reportId } = z.object({ reportId: z.string().min(1) }).parse(request.body ?? {});
      const result = await linkRawLaudToCommercialReport(id, reportId);

      if (!result) {
        return reply.code(409).send({
          message: "A ingestao precisa estar aprovada e o item nao pode estar vinculado a outro registro comercial."
        });
      }

      return {
        ...result,
        message: "Registro comercial vinculado. Defina o creditCost e publique o laudo para liberar o acesso do cliente."
      };
    }
  );

  app.post(
    "/api/v1/admin/raw-reports/:id/approve",
    { preHandler: app.requireRole({ allow: ["admin"] }) },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const actor = getActorFromRequest(request);
      const result = await approveRawLaud(id, actor.id);

      if (!result) {
        return reply.code(400).send({ message: "O laudo precisa ter a extração concluída antes da aprovação." });
      }

      return {
        ...result,
        message: "Ingestao aprovada. O PDF ainda precisa ser vinculado a um registro editorial, receber creditCost e ser publicado para ficar disponivel aos clientes."
      };
    }
  );
}
