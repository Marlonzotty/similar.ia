import type {
  CrmAiPrompt,
  CrmClient,
  CrmClientDocument,
  CrmLead,
  CrmMessageTemplate,
  CrmPlaybookStep,
  CrmProcess,
  CrmSocialPost
} from "@similiaria/domain";
import { env } from "../../config/env";
import { dbCrmStore } from "./repository";
import { messageTemplateSeed, playbookSeed } from "./seeds";

export type CrmBaseItem = { id: string; createdAt: string; updatedAt: string };

// Todo registro do CRM pertence a um login (ownerId = id do usuario autenticado).
// Nenhuma rota lista, cria ou altera registro de outro login.
export type CrmCollection<T extends CrmBaseItem, I> = {
  list: (ownerId: string) => Promise<T[]>;
  create: (ownerId: string, input: I) => Promise<T>;
  update: (ownerId: string, id: string, input: Partial<I>) => Promise<T | null>;
};

export type CrmStore = {
  attachDocument: (ownerId: string, documentId: string, fileUrl: string) => Promise<CrmClientDocument | null>;
  leads: CrmCollection<CrmLead, Omit<CrmLead, keyof CrmBaseItem>>;
  clients: CrmCollection<CrmClient, Omit<CrmClient, keyof CrmBaseItem>>;
  processes: CrmCollection<CrmProcess, Omit<CrmProcess, keyof CrmBaseItem>>;
  clientDocuments: CrmCollection<CrmClientDocument, Omit<CrmClientDocument, keyof CrmBaseItem>>;
  messageTemplates: CrmCollection<CrmMessageTemplate, Omit<CrmMessageTemplate, keyof CrmBaseItem>>;
  socialPosts: CrmCollection<CrmSocialPost, Omit<CrmSocialPost, keyof CrmBaseItem>>;
  aiPrompts: CrmCollection<CrmAiPrompt, Omit<CrmAiPrompt, keyof CrmBaseItem>>;
  playbookSteps: CrmCollection<CrmPlaybookStep, Omit<CrmPlaybookStep, keyof CrmBaseItem>>;
};

type Owned<T> = T & { ownerId: string };

function makeItem<T>(input: T): T & CrmBaseItem {
  const now = new Date().toISOString();
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

function createMemoryCollection<I extends object>(
  seed: I[] = []
): CrmCollection<I & CrmBaseItem, I> & { reset: () => void } {
  type Item = I & CrmBaseItem;
  const items: Owned<Item>[] = [];
  const seededOwners = new Set<string>();

  const ensureSeed = (ownerId: string) => {
    if (seed.length > 0 && !seededOwners.has(ownerId)) {
      seededOwners.add(ownerId);
      for (const entry of seed) {
        items.push({ ...makeItem({ ...entry }), ownerId });
      }
    }
  };

  return {
    list: async (ownerId) => {
      ensureSeed(ownerId);
      return items
        .filter((item) => item.ownerId === ownerId)
        .map(({ ownerId: _ownerId, ...item }) => item as Item);
    },
    create: async (ownerId, input: I) => {
      ensureSeed(ownerId);
      const item = makeItem(input);
      items.unshift({ ...item, ownerId });
      return item;
    },
    update: async (ownerId, id: string, input: Partial<I>) => {
      const index = items.findIndex((item) => item.id === id && item.ownerId === ownerId);
      if (index === -1) {
        return null;
      }
      const current = items[index];
      const updated = { ...current, ...input, updatedAt: new Date().toISOString() };
      items[index] = updated;
      const { ownerId: _ownerId, ...item } = updated;
      return item as Item;
    },
    reset: () => {
      items.length = 0;
      seededOwners.clear();
    }
  };
}

const leads = createMemoryCollection<Omit<CrmLead, keyof CrmBaseItem>>();
const clients = createMemoryCollection<Omit<CrmClient, keyof CrmBaseItem>>();
const processes = createMemoryCollection<Omit<CrmProcess, keyof CrmBaseItem>>();
const clientDocuments = createMemoryCollection<Omit<CrmClientDocument, keyof CrmBaseItem>>();
const messageTemplates = createMemoryCollection<Omit<CrmMessageTemplate, keyof CrmBaseItem>>(messageTemplateSeed);
const socialPosts = createMemoryCollection<Omit<CrmSocialPost, keyof CrmBaseItem>>();
const aiPrompts = createMemoryCollection<Omit<CrmAiPrompt, keyof CrmBaseItem>>();
const playbookSteps = createMemoryCollection<Omit<CrmPlaybookStep, keyof CrmBaseItem>>(playbookSeed);

const memoryCrmStore: CrmStore = {
  attachDocument: async (ownerId, id, fileUrl) => {
    const document = (await clientDocuments.list(ownerId)).find((item) => item.id === id);
    if (!document || document.fileUrl) return null;
    return clientDocuments.update(ownerId, id, { fileUrl });
  },
  leads,
  clients,
  processes,
  clientDocuments,
  messageTemplates,
  socialPosts,
  aiPrompts,
  playbookSteps
};

export const crmStore: CrmStore = env.CRM_STORE === "database" ? dbCrmStore : memoryCrmStore;

export function resetCrmStore() {
  leads.reset();
  clients.reset();
  processes.reset();
  clientDocuments.reset();
  messageTemplates.reset();
  socialPosts.reset();
  aiPrompts.reset();
  playbookSteps.reset();
}
