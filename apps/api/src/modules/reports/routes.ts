import type { FastifyInstance } from "fastify";
import { reportStatusValues } from "@similiaria/domain";
import { z } from "zod";
import { createReportSchema, updateReportSchema } from "./schemas";
import {
  buildReportDetail,
  buildReportDownloadContent,
  canAccessReport,
  createReportService,
  getReportService,
  listReportsService,
  logReportDownloadRequested,
  logReportViewed,
  updateReportService,
  getReportCreditCost
} from "./service";
import { consumeCreditsForLaud, hasPurchasedLaudAccess } from "../credits/repository";
import { getActorFromRequest } from "../auth/plugin";
import { generateLegalTopicsSchema } from "../agent/schemas";
import { generateLegalTopicsService, validateLegalTopicsRateLimit } from "../agent/service";
import { getPublishedLaudFile } from "../ingestion/repository";
import { getPdfStream } from "../files/object-storage";
import { CLIENT_PDF_FILENAME, clientVisibleReport } from "./public-projection";

export async function registerReportRoutes(app: FastifyInstance) {
  app.get(
    "/api/v1/admin/reports",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async () => {
      return {
        items: await listReportsService(),
        availableStatuses: reportStatusValues
      };
    }
  );

  app.get(
    "/api/v1/admin/reports/:id",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const params = z.object({ id: z.string() }).parse(request.params);
      const report = await getReportService(params.id);

      if (!report) {
        return reply.code(404).send({ message: "Report not found" });
      }

      return report;
    }
  );

  app.post(
    "/api/v1/admin/reports",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const input = createReportSchema.parse(request.body);
      const report = await createReportService(input, actor);

      return reply.code(201).send({
        id: report.id,
        status: report.status
      });
    }
  );

  app.patch(
    "/api/v1/admin/reports/:id",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const input = updateReportSchema.parse(request.body);
      const report = await updateReportService(params.id, input, actor);

      if (!report) {
        return reply.code(404).send({ message: "Report not found" });
      }

      return report;
    }
  );

  app.get(
    "/api/v1/reports/:id",
    { preHandler: app.requireRole({ allow: ["client", "reviewer", "admin"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const report = await getReportService(params.id);

      if (!report) {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (!canAccessReport(report, actor.role)) {
        return reply.code(403).send({ message: "Clients can only access published reports" });
      }

      let creditsRemaining: number | undefined;
      if (actor.role === "client") {
        const consumption = await consumeCreditsForLaud(actor.id, report.id, getReportCreditCost(report));
        if (!consumption.ok) {
          return reply.code(402).send({
            message: "Créditos insuficientes para ler este laudo.",
            creditsRequired: getReportCreditCost(report),
            creditsAvailable: consumption.balance
          });
        }
        creditsRemaining = consumption.balance;
      }

      await logReportViewed(report, actor).catch(() => request.log.warn("Report view audit unavailable"));
      return {
        ...buildReportDetail(report, actor.role),
        ...(creditsRemaining === undefined ? {} : { creditsRemaining })
      };
    }
  );

  app.get(
    "/api/v1/reports/:id/download",
    { preHandler: app.requireRole({ allow: ["client", "reviewer", "admin"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const report = await getReportService(params.id);

      if (!report) {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (!canAccessReport(report, actor.role)) {
        return reply.code(403).send({ message: "Clients can only download published reports" });
      }

      if (!report.file.uploaded || report.file.malwareScanStatus !== "clean") {
        return reply.code(410).send({ message: "Report file is not available for download" });
      }

      if (actor.role === "client" && !await hasPurchasedLaudAccess(actor.id, report.id)) {
        return reply.code(403).send({ message: "Abra o laudo com créditos antes de baixar o PDF." });
      }
      reply.header("cache-control", "private, no-store");
      let file: Buffer | NodeJS.ReadableStream | null;
      let importedFilename: string | undefined;
      try {
        const editorial = await buildReportDownloadContent(report);
        file = editorial.file;
        if (!file && editorial.allowLegacy) {
          const imported = await getPublishedLaudFile(report.id);
          if (imported) {
            file = await getPdfStream(imported.path);
            importedFilename = imported.filename;
          }
        }
      } catch {
        return reply.code(503).send({ message: "Não foi possível acessar o PDF agora. Tente novamente." });
      }
      if (!file) return reply.code(410).send({ message: "Não há PDF disponível para este laudo." });

      await logReportDownloadRequested(report, actor).catch(() => request.log.warn("Report download audit unavailable"));
      const displayFilename = Buffer.from(actor.role === "client" ? CLIENT_PDF_FILENAME : (importedFilename ?? report.file.originalFilename ?? `${report.id}.pdf`)).toString("utf8");
      const asciiFilename = displayFilename.replace(/[^\x20-\x7e]|["\\/]/gu, "_");
      const utf8Filename = encodeURIComponent(displayFilename).replace(/['()*]/gu, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
      return reply
        .header("content-type", "application/pdf")
        .header("content-disposition", `attachment; filename="${asciiFilename}"; filename*=UTF-8''${utf8Filename}`)
        .send(file);
    }
  );

  app.post(
    "/api/v1/reports/:id/legal-topics",
    { preHandler: app.requireRole({ allow: ["client", "reviewer", "admin"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const report = await getReportService(params.id);

      if (!report) {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (!canAccessReport(report, actor.role)) {
        return reply.code(403).send({ message: "Clients can only generate topics for published reports" });
      }

      // Generating topics returns excerpts and citations from the full report, not the free preview.
      if (actor.role === "client" && !await hasPurchasedLaudAccess(actor.id, report.id)) {
        return reply.code(403).send({ message: "Abra o laudo com créditos antes de gerar tópicos." });
      }

      const rateLimitError = validateLegalTopicsRateLimit(actor);

      if (rateLimitError) {
        return reply.code(429).send({ message: rateLimitError.message });
      }

      const body = generateLegalTopicsSchema.parse(request.body ?? {});
      const response = await generateLegalTopicsService(actor.role === "client" ? clientVisibleReport(report) : report, body, actor, request.log);

      return reply.code(200).send(response);
    }
  );
}
