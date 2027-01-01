import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getActorFromRequest } from "../auth/plugin";
import { attachReportFileService } from "../reports/service";
import { EDITORIAL_PDF_MAX_BYTES, editorialScanReceiptSchema } from "./editorial-scan-receipt";

const uploadReportFileSchema = z.object({
  filename: z.string().min(1).max(255).refine((value) => !/[\r\n"]/u.test(value), "Invalid filename"),
  mimeType: z.literal("application/pdf"),
  sizeBytes: z.number().int().positive().max(EDITORIAL_PDF_MAX_BYTES),
  contentBase64: z.string().min(1).max(21 * 1024 * 1024).optional(),
  scanReceipt: editorialScanReceiptSchema.optional()
});

function decodePdf(contentBase64: string) {
  const encoded = contentBase64.startsWith("data:application/pdf;base64,")
    ? contentBase64.slice("data:application/pdf;base64,".length)
    : contentBase64;

  if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(encoded)) {
    return null;
  }

  const bytes = Buffer.from(encoded, "base64");
  return bytes.subarray(0, 5).toString("ascii") === "%PDF-" ? bytes : null;
}

export async function registerFileRoutes(app: FastifyInstance) {
  app.post(
    "/api/v1/admin/reports/:id/file",
    { preHandler: app.requireRole({ allow: ["admin", "reviewer"] }) },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const params = z.object({ id: z.string() }).parse(request.params);
      const input = uploadReportFileSchema.parse(request.body ?? {});
      const decodedBytes = input.contentBase64 ? decodePdf(input.contentBase64) : undefined;

      if (input.contentBase64 && !decodedBytes) {
        return reply.code(400).send({ message: "Invalid PDF content" });
      }

      const bytes = decodedBytes ?? undefined;

      if (bytes && bytes.byteLength !== input.sizeBytes) {
        return reply.code(400).send({ message: "PDF size does not match uploaded content" });
      }

      const result = await attachReportFileService(
        params.id,
        {
          filename: input.filename,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          bytes,
          scanReceipt: input.scanReceipt
        },
        actor
      );

      if (result.kind === "not_found") {
        return reply.code(404).send({ message: "Report not found" });
      }

      if (result.kind === "missing_file") return reply.code(400).send({ message: "Selecione o PDF para anexar." });
      if (result.kind === "file_flagged") return reply.code(422).send({ message: "O PDF foi bloqueado pela verificação de segurança." });
      if (result.kind === "receipt_invalid") return reply.code(422).send({ message: "Comprovante de scan inválido, expirado ou indisponível nesta configuração." });
      if (result.kind === "receipt_replayed") return reply.code(409).send({ message: "Comprovante de scan já utilizado. Gere outro comprovante." });
      if (result.kind === "storage_unavailable") return reply.code(503).send({ message: "Não foi possível guardar o PDF. O laudo não foi alterado." });
      return reply.code(201).send(result.file);
    }
  );
}
