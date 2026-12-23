import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { CRM_DOCUMENT_MAX_BYTES, CRM_DOCUMENT_MIME_BY_EXTENSION, crmDocumentMimeForFilename } from "@similiaria/domain";
import { crmStore } from "./store";
import { getActorFromRequest } from "../auth/plugin";
import { deleteUnattachedCrmObject, getCrmObjectStream, isObjectStoragePath, putCrmObject } from "../files/object-storage";
import {
  createAiPromptSchema,
  createClientDocumentSchema,
  createClientSchema,
  createLeadSchema,
  createMessageTemplateSchema,
  createPlaybookStepSchema,
  createProcessSchema,
  createSocialPostSchema,
  updateAiPromptSchema,
  updateClientDocumentSchema,
  updateClientSchema,
  updateLeadSchema,
  updateMessageTemplateSchema,
  updatePlaybookStepSchema,
  updateProcessSchema,
  updateSocialPostSchema
} from "./schemas";

type CrudConfig = {
  basePath: string;
  present?: (record: unknown) => unknown;
  clientLinked?: boolean;
  createSchema: z.ZodTypeAny;
  updateSchema: z.ZodTypeAny;
  collection: {
    list: (ownerId: string) => Promise<unknown[]>;
    create: (ownerId: string, input: any) => Promise<unknown>;
    update: (ownerId: string, id: string, input: any) => Promise<unknown | null>;
  };
};

// A relation is accepted only when the client is owned by the caller.
async function resolveClientLink(ownerId: string, input: Record<string, unknown>, existingId?: unknown) {
  const id = input.clientId === undefined ? existingId : input.clientId;
  if (typeof id !== "string") return input;
  const client = (await crmStore.clients.list(ownerId)).find((record) => record.id === id);
  if (!client) return null;
  return { ...input, clientId: client.id, clientName: client.name };
}

// O CRM inteiro fica dentro do login: qualquer usuario autenticado tem o
// proprio CRM, e cada rota opera apenas nos registros do dono (ownerId).
function registerCrud(app: FastifyInstance, config: CrudConfig) {
  app.get(
    config.basePath,
    { preHandler: app.authenticate },
    async (request) => {
      const actor = getActorFromRequest(request);
      const items = await config.collection.list(actor.id);
      return { items: config.present ? items.map(config.present) : items };
    }
  );

  app.post(
    config.basePath,
    { preHandler: app.authenticate },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const parsed = config.createSchema.parse(request.body ?? {});
      const input = config.clientLinked ? await resolveClientLink(actor.id, parsed) : parsed;
      if (!input) return reply.code(404).send({ message: "Cliente não encontrado" });
      const created = await config.collection.create(actor.id, input);
      return reply.code(201).send(config.present?.(created) ?? created);
    }
  );

  app.patch(
    `${config.basePath}/:id`,
    { preHandler: app.authenticate },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const parsed = config.updateSchema.parse(request.body ?? {});
      let input = parsed;
      if (config.clientLinked) {
        const existing = (await config.collection.list(actor.id)).find((record) => (record as { id: string }).id === id) as { clientId?: string | null } | undefined;
        if (!existing) return reply.code(404).send({ message: "Item não encontrado" });
        input = await resolveClientLink(actor.id, parsed, existing.clientId);
        if (!input) return reply.code(404).send({ message: "Cliente não encontrado" });
      }
      const updated = await config.collection.update(actor.id, id, input);

      if (!updated) {
        return reply.code(404).send({ message: "Item não encontrado" });
      }

      return config.present?.(updated) ?? updated;
    }
  );
}

const DOCUMENT_MIME_TYPES = [
  CRM_DOCUMENT_MIME_BY_EXTENSION.pdf,
  CRM_DOCUMENT_MIME_BY_EXTENSION.png,
  CRM_DOCUMENT_MIME_BY_EXTENSION.jpg,
  CRM_DOCUMENT_MIME_BY_EXTENSION.docx
] as const;

const uploadDocumentFileSchema = z.object({
  filename: z.string().min(1).max(255).refine((value) => !/[\r\n"]/u.test(value), "Invalid filename"),
  mimeType: z.enum(DOCUMENT_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(CRM_DOCUMENT_MAX_BYTES),
  contentBase64: z.string().min(1).max(21 * 1024 * 1024)
});

const MAGIC_BYTES: Record<(typeof DOCUMENT_MIME_TYPES)[number], number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [0x50, 0x4b, 0x03, 0x04]
};

function decodeDocumentFile(mimeType: (typeof DOCUMENT_MIME_TYPES)[number], contentBase64: string) {
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(contentBase64) || contentBase64.length % 4 !== 0) {
    return null;
  }

  const bytes = Buffer.from(contentBase64, "base64");
  const magic = MAGIC_BYTES[mimeType];

  if (bytes.byteLength < magic.length || !magic.every((byte, index) => bytes[index] === byte)) {
    return null;
  }

  return bytes;
}

function filenameFromObjectPath(path: string) {
  const key = path.split("/").pop() ?? "documento";
  return key.replace(/^[0-9a-f-]{36}-/u, "").replace(/[^\w.\- ()]/gu, "_");
}

function presentDocument(record: unknown) {
  const { fileUrl, ...metadata } = record as { fileUrl?: string } & Record<string, unknown>;
  return { ...metadata, hasFile: Boolean(fileUrl && isObjectStoragePath(fileUrl)) };
}

export async function registerCrmRoutes(app: FastifyInstance) {
  registerCrud(app, {
    basePath: "/api/v1/crm/leads",
    createSchema: createLeadSchema,
    updateSchema: updateLeadSchema,
    collection: crmStore.leads
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/clients",
    createSchema: createClientSchema,
    updateSchema: updateClientSchema,
    collection: crmStore.clients
  });

  app.get("/api/v1/crm/clients/:id/overview", { preHandler: app.authenticate }, async (request, reply) => {
    const actor = getActorFromRequest(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const client = (await crmStore.clients.list(actor.id)).find((item) => item.id === id);
    if (!client) return reply.code(404).send({ message: "Cliente não encontrado" });
    const [processes, documents] = await Promise.all([
      crmStore.processes.list(actor.id), crmStore.clientDocuments.list(actor.id)
    ]);
    return {
      client,
      processes: processes.filter((item) => item.clientId === id),
      documents: documents.filter((item) => item.clientId === id).map(presentDocument)
    };
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/processes",
    createSchema: createProcessSchema,
    updateSchema: updateProcessSchema,
    collection: crmStore.processes,
    clientLinked: true
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/documents",
    createSchema: createClientDocumentSchema,
    updateSchema: updateClientDocumentSchema,
    collection: { ...crmStore.clientDocuments, create: (actor, input) => crmStore.clientDocuments.create(actor, { ...input, fileUrl: "", clientId: input.clientId ?? null }) },
    present: presentDocument,
    clientLinked: true
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/message-templates",
    createSchema: createMessageTemplateSchema,
    updateSchema: updateMessageTemplateSchema,
    collection: crmStore.messageTemplates
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/social-posts",
    createSchema: createSocialPostSchema,
    updateSchema: updateSocialPostSchema,
    collection: crmStore.socialPosts
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/prompts",
    createSchema: createAiPromptSchema,
    updateSchema: updateAiPromptSchema,
    collection: crmStore.aiPrompts
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/playbook",
    createSchema: createPlaybookStepSchema,
    updateSchema: updatePlaybookStepSchema,
    collection: crmStore.playbookSteps
  });

  // Upload do arquivo do documento para o object storage privado (R2).
  // Apenas o dono do registro pode anexar o arquivo.
  app.post(
    "/api/v1/crm/documents/:id/file",
    { preHandler: app.authenticate },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const document = (await crmStore.clientDocuments.list(actor.id)).find((item) => item.id === id);

      if (!document) {
        return reply.code(404).send({ message: "Documento não encontrado" });
      }

      if (document.fileUrl) return reply.code(409).send({ message: "Este documento já tem um arquivo." });

      const input = uploadDocumentFileSchema.parse(request.body ?? {});
      if (crmDocumentMimeForFilename(input.filename) !== input.mimeType) {
        return reply.code(400).send({ message: "A extensão do arquivo não corresponde ao tipo informado" });
      }
      const bytes = decodeDocumentFile(input.mimeType, input.contentBase64);

      if (!bytes) {
        return reply.code(400).send({ message: "Conteúdo do arquivo inválido para o tipo informado" });
      }

      if (bytes.byteLength !== input.sizeBytes) {
        return reply.code(400).send({ message: "Tamanho do arquivo não confere com o conteúdo enviado" });
      }

      const safeFilename = input.filename.replace(/[^\w.\- ()]/gu, "_");
      const key = `crm/documents/${actor.id}/${document.id}/${crypto.randomUUID()}-${safeFilename}`;

      let fileUrl: string;
      try {
        fileUrl = await putCrmObject(key, bytes, input.mimeType);
      } catch (error) {
        if (error instanceof Error && /not configured/i.test(error.message)) {
          return reply.code(503).send({ message: "Armazenamento de arquivos não configurado" });
        }
        throw error;
      }

      const updated = await crmStore.attachDocument(actor.id, document.id, fileUrl);
      if (!updated) {
        await deleteUnattachedCrmObject(key).catch(() => request.log.warn({ documentId: id }, "CRM attachment cleanup needed"));
        return reply.code(409).send({ message: "Este documento já tem um arquivo." });
      }
      return reply.code(201).send(presentDocument(updated));
    }
  );

  // Download do arquivo: somente o dono do documento.
  app.get(
    "/api/v1/crm/documents/:id/file",
    { preHandler: app.authenticate },
    async (request, reply) => {
      const actor = getActorFromRequest(request);
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const document = (await crmStore.clientDocuments.list(actor.id)).find((item) => item.id === id);

      if (!document) {
        return reply.code(404).send({ message: "Documento não encontrado" });
      }

      if (!document.fileUrl || !isObjectStoragePath(document.fileUrl)) {
        return reply.code(410).send({ message: "Arquivo ainda não disponível para este documento" });
      }

      let stream: NodeJS.ReadableStream;
      try {
        stream = await getCrmObjectStream(document.fileUrl, `crm/documents/${actor.id}/${document.id}/`);
      } catch (error) {
        if (error instanceof Error && /not configured/i.test(error.message)) {
          return reply.code(503).send({ message: "Armazenamento de arquivos não configurado" });
        }
        throw error;
      }

      const filename = filenameFromObjectPath(document.fileUrl);
      return reply
        .header("content-type", crmDocumentMimeForFilename(filename) ?? "application/octet-stream")
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .header("access-control-expose-headers", "Content-Disposition")
        .header("content-disposition", `attachment; filename="${filename}"`)
        .send(stream);
    }
  );
}
