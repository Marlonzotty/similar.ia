import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { crmCollections } from "./store";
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
  createSchema: z.ZodTypeAny;
  updateSchema: z.ZodTypeAny;
  collection: {
    list: () => unknown[];
    create: (input: any) => unknown;
    update: (id: string, input: any) => unknown | null;
  };
};

const readRoles: { allow: ("admin" | "reviewer" | "client")[] } = { allow: ["admin", "reviewer", "client"] };
const writeRoles: { allow: ("admin" | "reviewer" | "client")[] } = { allow: ["admin", "reviewer"] };

function registerCrud(app: FastifyInstance, config: CrudConfig) {
  app.get(
    config.basePath,
    { preHandler: app.requireRole(readRoles) },
    async () => ({ items: config.collection.list() })
  );

  app.post(
    config.basePath,
    { preHandler: app.requireRole(writeRoles) },
    async (request, reply) => {
      const input = config.createSchema.parse(request.body ?? {});
      const created = config.collection.create(input);
      return reply.code(201).send(created);
    }
  );

  app.patch(
    `${config.basePath}/:id`,
    { preHandler: app.requireRole(writeRoles) },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const input = config.updateSchema.parse(request.body ?? {});
      const updated = config.collection.update(id, input);

      if (!updated) {
        return reply.code(404).send({ message: "Item não encontrado" });
      }

      return updated;
    }
  );
}

export async function registerCrmRoutes(app: FastifyInstance) {
  registerCrud(app, {
    basePath: "/api/v1/crm/leads",
    createSchema: createLeadSchema,
    updateSchema: updateLeadSchema,
    collection: crmCollections.leads
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/clients",
    createSchema: createClientSchema,
    updateSchema: updateClientSchema,
    collection: crmCollections.clients
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/processes",
    createSchema: createProcessSchema,
    updateSchema: updateProcessSchema,
    collection: crmCollections.processes
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/documents",
    createSchema: createClientDocumentSchema,
    updateSchema: updateClientDocumentSchema,
    collection: crmCollections.clientDocuments
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/message-templates",
    createSchema: createMessageTemplateSchema,
    updateSchema: updateMessageTemplateSchema,
    collection: crmCollections.messageTemplates
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/social-posts",
    createSchema: createSocialPostSchema,
    updateSchema: updateSocialPostSchema,
    collection: crmCollections.socialPosts
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/prompts",
    createSchema: createAiPromptSchema,
    updateSchema: updateAiPromptSchema,
    collection: crmCollections.aiPrompts
  });

  registerCrud(app, {
    basePath: "/api/v1/crm/playbook",
    createSchema: createPlaybookStepSchema,
    updateSchema: updatePlaybookStepSchema,
    collection: crmCollections.playbookSteps
  });
}
