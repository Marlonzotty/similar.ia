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
import { queryDatabase, withTransaction } from "../../db/client";
import type { CrmBaseItem, CrmCollection, CrmStore } from "./store";
import { messageTemplateSeed, playbookSeed } from "./seeds";

type Row = Record<string, unknown>;

function toIsoDate(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value);
}

function toIsoTimestamp(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toMoney(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function baseFromRow<T>(row: Row, fields: Row): T {
  return {
    ...fields,
    id: String(row.id),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at)
  } as T;
}

async function dbList<T>(table: string, ownerId: string, fromRow: (row: Row) => T): Promise<T[]> {
  const result = await queryDatabase(
    `SELECT * FROM ${table} WHERE owner_user_id = $1 ORDER BY created_at DESC`,
    [ownerId]
  );
  return result.rows.map(fromRow);
}

async function dbInsert<T>(
  table: string,
  ownerId: string,
  columns: Record<string, unknown>,
  fromRow: (row: Row) => T
): Promise<T> {
  const withOwner: Record<string, unknown> = { owner_user_id: ownerId, ...columns };
  const keys = Object.keys(withOwner);
  const placeholders = keys.map((_, index) => `$${index + 1}`).join(", ");
  const result = await queryDatabase(
    `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${placeholders}) RETURNING *`,
    keys.map((key) => withOwner[key])
  );
  return fromRow(result.rows[0]);
}

async function dbUpdate<T>(
  table: string,
  ownerId: string,
  id: string,
  updates: Record<string, unknown>,
  fromRow: (row: Row) => T
): Promise<T | null> {
  const keys = Object.keys(updates).filter((key) => updates[key] !== undefined);
  if (keys.length === 0) {
    const current = await queryDatabase(`SELECT * FROM ${table} WHERE id = $1 AND owner_user_id = $2`, [id, ownerId]);
    return current.rows[0] ? fromRow(current.rows[0]) : null;
  }
  const assignments = keys.map((key, index) => `${key} = $${index + 1}`).join(", ");
  const result = await queryDatabase(
    `UPDATE ${table} SET ${assignments}, updated_at = NOW()
     WHERE id = $${keys.length + 1} AND owner_user_id = $${keys.length + 2} RETURNING *`,
    [...keys.map((key) => updates[key]), id, ownerId]
  );
  return result.rows[0] ? fromRow(result.rows[0]) : null;
}

function pickDefined(input: Record<string, unknown>, map: Record<string, string>): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  for (const [inputKey, column] of Object.entries(map)) {
    if (input[inputKey] !== undefined) {
      updates[column] = input[inputKey];
    }
  }
  return updates;
}

function dbCollection<T extends CrmBaseItem, I extends Record<string, unknown>>(config: {
  table: string;
  columnMap: Record<string, string>;
  fromRow: (row: Row) => T;
}): CrmCollection<T, I> {
  return {
    list: (ownerId) => dbList(config.table, ownerId, config.fromRow),
    create: (ownerId, input) =>
      dbInsert(config.table, ownerId, pickDefined(input as Record<string, unknown>, config.columnMap), config.fromRow),
    update: (ownerId, id, input) =>
      dbUpdate(config.table, ownerId, id, pickDefined(input as Record<string, unknown>, config.columnMap), config.fromRow)
  };
}

const leadFromRow = (row: Row): CrmLead =>
  baseFromRow<CrmLead>(row, {
    name: row.name,
    firstContactAt: toIsoDate(row.first_contact_at),
    phone: row.phone ?? "",
    practiceArea: row.practice_area ?? "",
    notes: row.notes ?? "",
    source: row.source ?? "",
    lastContactAt: toIsoDate(row.last_contact_at),
    nextContactAt: toIsoDate(row.next_contact_at),
    nextAction: row.next_action ?? "",
    followUpStage: row.follow_up_stage,
    quotedValue: toMoney(row.quoted_value)
  });

const clientFromRow = (row: Row): CrmClient =>
  baseFromRow<CrmClient>(row, {
    name: row.name,
    status: row.status,
    intakeSummary: row.intake_summary ?? "",
    pendingDocuments: row.pending_documents ?? "",
    practiceArea: row.practice_area ?? "",
    value: toMoney(row.value),
    paymentMethod: row.payment_method ?? "",
    phone: row.phone ?? "",
    notes: row.notes ?? ""
  });

const processFromRow = (row: Row): CrmProcess =>
  baseFromRow<CrmProcess>(row, {
    clientId: row.client_id ? String(row.client_id) : null,
    clientName: row.client_name,
    court: row.court ?? "",
    caseNumber: row.case_number ?? "",
    filedAt: toIsoDate(row.filed_at),
    phase: row.phase ?? "",
    responseDeadline: toIsoDate(row.response_deadline),
    deadlineSource: row.deadline_source ?? "",
    deadlineOwner: row.deadline_owner ?? "",
    status: row.status
  });

const documentFromRow = (row: Row): CrmClientDocument =>
  baseFromRow<CrmClientDocument>(row, {
    clientName: row.client_name,
    clientId: row.client_id ? String(row.client_id) : null,
    title: row.title,
    fileUrl: row.file_url ?? "",
    notes: row.notes ?? ""
  });

const messageTemplateFromRow = (row: Row): CrmMessageTemplate =>
  baseFromRow<CrmMessageTemplate>(row, {
    category: row.category,
    title: row.title,
    content: row.content
  });

const socialPostFromRow = (row: Row): CrmSocialPost =>
  baseFromRow<CrmSocialPost>(row, {
    network: row.network,
    format: row.format,
    title: row.title,
    centralTheme: row.central_theme ?? "",
    scheduledFor: toIsoDate(row.scheduled_for),
    status: row.status,
    notes: row.notes ?? "",
    caption: row.caption ?? "",
    inspirationUrl: row.inspiration_url ?? ""
  });

const aiPromptFromRow = (row: Row): CrmAiPrompt =>
  baseFromRow<CrmAiPrompt>(row, {
    title: row.title,
    purpose: row.purpose ?? "",
    content: row.content
  });

const playbookStepFromRow = (row: Row): CrmPlaybookStep =>
  baseFromRow<CrmPlaybookStep>(row, {
    stage: row.stage,
    title: row.title,
    guidance: row.guidance ?? ""
  });



// Semeia modelos de mensagem e etapas do playbook na primeira lista de cada
// login, para cada usuario adaptar a propria copia a partir do video.
async function ensureSeedsForOwner(ownerId: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 517))", [ownerId]);
    const templates = await client.query<{ count: string }>(
      "SELECT COUNT(*)::TEXT AS count FROM crm_message_templates WHERE owner_user_id = $1",
      [ownerId]
    );
    if (Number(templates.rows[0]?.count ?? 0) === 0) {
      for (const item of messageTemplateSeed) {
        await client.query(
          "INSERT INTO crm_message_templates (owner_user_id, category, title, content) VALUES ($1, $2, $3, $4)",
          [ownerId, item.category, item.title, item.content]
        );
      }
    }
    const steps = await client.query<{ count: string }>(
      "SELECT COUNT(*)::TEXT AS count FROM crm_playbook_steps WHERE owner_user_id = $1",
      [ownerId]
    );
    if (Number(steps.rows[0]?.count ?? 0) === 0) {
      for (const item of playbookSeed) {
        await client.query(
          "INSERT INTO crm_playbook_steps (owner_user_id, stage, title, guidance) VALUES ($1, $2, $3, $4)",
          [ownerId, item.stage, item.title, item.guidance]
        );
      }
    }
  });
}

function seededCollection<T extends CrmBaseItem, I extends Record<string, unknown>>(
  collection: CrmCollection<T, I>
): CrmCollection<T, I> {
  return {
    list: async (ownerId) => {
      await ensureSeedsForOwner(ownerId);
      return collection.list(ownerId);
    },
    create: async (ownerId, input) => {
      await ensureSeedsForOwner(ownerId);
      return collection.create(ownerId, input);
    },
    update: collection.update
  };
}

export const dbCrmStore: CrmStore = {
  attachDocument: async (ownerId, id, fileUrl) => {
    const result = await queryDatabase(
      `UPDATE crm_client_documents SET file_url = $3, updated_at = NOW()
       WHERE owner_user_id = $1 AND id = $2 AND COALESCE(file_url, '') = '' RETURNING *`,
      [ownerId, id, fileUrl]
    );
    return result.rows[0] ? documentFromRow(result.rows[0]) : null;
  },
  leads: dbCollection({
    table: "crm_leads",
    columnMap: {
      name: "name",
      firstContactAt: "first_contact_at",
      phone: "phone",
      practiceArea: "practice_area",
      notes: "notes",
      source: "source",
      lastContactAt: "last_contact_at",
      nextContactAt: "next_contact_at",
      nextAction: "next_action",
      followUpStage: "follow_up_stage",
      quotedValue: "quoted_value"
    },
    fromRow: leadFromRow
  }),
  clients: dbCollection({
    table: "crm_clients",
    columnMap: {
      name: "name",
      status: "status",
      intakeSummary: "intake_summary",
      pendingDocuments: "pending_documents",
      practiceArea: "practice_area",
      value: "value",
      paymentMethod: "payment_method",
      phone: "phone",
      notes: "notes"
    },
    fromRow: clientFromRow
  }),
  processes: dbCollection({
    table: "crm_processes",
    columnMap: {
      clientName: "client_name",
      clientId: "client_id",
      court: "court",
      caseNumber: "case_number",
      filedAt: "filed_at",
      phase: "phase",
      responseDeadline: "response_deadline",
      deadlineSource: "deadline_source",
      deadlineOwner: "deadline_owner",
      status: "status"
    },
    fromRow: processFromRow
  }),
  clientDocuments: dbCollection({
    table: "crm_client_documents",
    columnMap: {
      clientName: "client_name",
      clientId: "client_id",
      title: "title",
      fileUrl: "file_url",
      notes: "notes"
    },
    fromRow: documentFromRow
  }),
  messageTemplates: seededCollection(
    dbCollection({
      table: "crm_message_templates",
      columnMap: { category: "category", title: "title", content: "content" },
      fromRow: messageTemplateFromRow
    })
  ),
  socialPosts: dbCollection({
    table: "crm_social_posts",
    columnMap: {
      network: "network",
      format: "format",
      title: "title",
      centralTheme: "central_theme",
      scheduledFor: "scheduled_for",
      status: "status",
      notes: "notes",
      caption: "caption",
      inspirationUrl: "inspiration_url"
    },
    fromRow: socialPostFromRow
  }),
  aiPrompts: dbCollection({
    table: "crm_ai_prompts",
    columnMap: { title: "title", purpose: "purpose", content: "content" },
    fromRow: aiPromptFromRow
  }),
  playbookSteps: seededCollection(
    dbCollection({
      table: "crm_playbook_steps",
      columnMap: { stage: "stage", title: "title", guidance: "guidance" },
      fromRow: playbookStepFromRow
    })
  )
};

async function verifyCrmOwnerTables() {
  const tables = ["leads", "clients", "processes", "client_documents", "message_templates", "social_posts", "ai_prompts", "playbook_steps"];
  for (const table of tables) await queryDatabase(`SELECT owner_user_id FROM crm_${table} LIMIT 0`);
}

// Fixed, additive migrations; identifiers never come from a request.
const crmColumnUpgrades = [
  {
    table: "crm_processes",
    verify: "SELECT deadline_source, deadline_owner FROM crm_processes LIMIT 0",
    alter: "ALTER TABLE crm_processes ADD COLUMN IF NOT EXISTS deadline_source VARCHAR(300), ADD COLUMN IF NOT EXISTS deadline_owner VARCHAR(120)"
  },
  {
    table: "crm_leads",
    verify: "SELECT next_contact_at, next_action FROM crm_leads LIMIT 0",
    alter: "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS next_contact_at DATE, ADD COLUMN IF NOT EXISTS next_action VARCHAR(300)"
  },
  {
    table: "crm_clients",
    verify: "SELECT intake_summary, pending_documents FROM crm_clients LIMIT 0",
    alter: "ALTER TABLE crm_clients ADD COLUMN IF NOT EXISTS intake_summary TEXT, ADD COLUMN IF NOT EXISTS pending_documents TEXT"
  },
  {
    table: "crm_processes",
    verify: "SELECT client_id FROM crm_processes LIMIT 0",
    alter: "ALTER TABLE crm_processes ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES crm_clients(id) ON DELETE SET NULL"
  }
] as const;

export async function verifyCrmDatabase() {
  await verifyCrmOwnerTables();
  for (const upgrade of crmColumnUpgrades) await queryDatabase(upgrade.verify);
}

// Healthy tables require no DDL; legacy/unowned tables are never repaired.
export async function prepareCrmDatabase(): Promise<boolean> {
  await verifyCrmOwnerTables();
  const missing: (typeof crmColumnUpgrades)[number][] = [];
  for (const upgrade of crmColumnUpgrades) {
    try {
      await queryDatabase(upgrade.verify);
    } catch (error) {
      if (!(error instanceof Error) || (error as { code?: string }).code !== "42703") throw error;
      const owner = await queryDatabase(`SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass($1) AND attname = 'owner_user_id'
          AND attnotnull AND NOT attisdropped`, [upgrade.table]);
      if (owner.rowCount !== 1) throw new Error("CRM schema requires explicit legacy migration review");
      missing.push(upgrade);
    }
  }
  if (!missing.length) return false;
  try {
    await withTransaction(async (client) => {
      await client.query("SET LOCAL lock_timeout = '5s'");
      await client.query("SET LOCAL statement_timeout = '15s'");
      for (const upgrade of missing) await client.query(upgrade.alter);
    });
  } catch (error) {
    throw new Error("CRM optional columns missing; apply npm run db:migrate with the database owner after backup", { cause: error });
  }
  await verifyCrmDatabase();
  return true;
}
