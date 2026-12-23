import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

// Only an explicitly selected disposable local database may be used.
const database = process.env.CRM_SCHEMA_TEST_DATABASE_URL;
test("CRM schema upgrade retains old rows and repairs deadline, lead and client writes", { skip: !database }, async () => {
  const target = new URL(database!);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(target.hostname));
  assert.match(target.pathname, /^\/similiaria_crm_schema_test(?:_[a-z0-9]+)?$/);
  process.env.DATABASE_URL = database!;
  process.env.DATABASE_SSL = "false";
  process.env.NODE_ENV = "test";
  process.env.CRM_STORE = "database";
  process.env.CRM_ENABLED = "true";
  process.env.EDITORIAL_STORE = "memory";
  const { queryDatabase, closeDatabase } = await import("../../db/client.js");
  const { prepareCrmDatabase, verifyCrmDatabase } = await import("./repository.js");
  const { createApp } = await import("../../app.js");
  const app = createApp();
  try {
    const existing = await queryDatabase("SELECT COUNT(*) AS count FROM pg_tables WHERE schemaname = current_schema()");
    assert.equal(Number(existing.rows[0].count), 0, "Use a new disposable database");
    const sql = await readFile(resolve(process.cwd(), "../../infra/db/crm.sql"), "utf8");
    const oldSql = sql.replace(/ALTER TABLE crm_processes\s+ADD COLUMN IF NOT EXISTS deadline_source VARCHAR\(300\),\s+ADD COLUMN IF NOT EXISTS deadline_owner VARCHAR\(120\);/, "");
    assert.notEqual(oldSql, sql);
    const legacySql = oldSql.replace(/ALTER TABLE crm_leads\s+ADD COLUMN IF NOT EXISTS next_contact_at DATE,\s+ADD COLUMN IF NOT EXISTS next_action VARCHAR\(300\);/, "");
    assert.notEqual(legacySql, oldSql);
    await queryDatabase(await readFile(resolve(process.cwd(), "../../infra/db/ingestion.sql"), "utf8"));
    const beforeIntakeSql = legacySql
      .replace(/ALTER TABLE crm_clients\s+ADD COLUMN IF NOT EXISTS intake_summary TEXT,\s+ADD COLUMN IF NOT EXISTS pending_documents TEXT;/, "")
      .replace(/ALTER TABLE crm_processes\s+ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES crm_clients\(id\) ON DELETE SET NULL;/, "");
    assert.notEqual(beforeIntakeSql, legacySql);
    await queryDatabase(beforeIntakeSql);
    await queryDatabase(await readFile(resolve(process.cwd(), "../../infra/db/editorial.sql"), "utf8"));
    await app.ready();

    const login = await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: {
      email: "admin@similiaria.local", password: "admin123"
    } });
    assert.equal(login.statusCode, 200);
    const auth = login.json();
    const headers = { authorization: `Bearer ${auth.session.token}` };
    const url = "/api/v1/crm/processes";
    const old = await queryDatabase(
      "INSERT INTO crm_processes (owner_user_id, client_name, response_deadline) VALUES ($1, $2, $3) RETURNING id",
      [auth.user.id, "Cliente fictício anterior", "2027-01-04"]
    );
    const oldId = old.rows[0].id;
    const leadUrl = "/api/v1/crm/leads";
    const oldLead = await queryDatabase("INSERT INTO crm_leads (owner_user_id, name, follow_up_stage) VALUES ($1, $2, $3) RETURNING id",
      [auth.user.id, "Lead anterior", "follow_up_2"]);
    const oldClient = await queryDatabase("INSERT INTO crm_clients (owner_user_id, name) VALUES ($1, $2) RETURNING id", [auth.user.id, "Cliente anterior"]);
    await assert.rejects(verifyCrmDatabase, { code: "42703" });
    const notReady = await app.inject({ method: "GET", url: "/api/v1/readiness" });
    assert.equal(notReady.statusCode, 503);
    assert.equal(notReady.json().checks.database, "ok");
    assert.equal(notReady.json().checks.crmSchema, "failed");
    const payload = { clientName: "Cliente fictício novo", responseDeadline: "2027-01-05",
      deadlineSource: "Intimação teste", deadlineOwner: "Equipe fictícia" };
    const failure = await app.inject({ method: "POST", url, headers, payload });
    assert.equal(failure.statusCode, 500);

    assert.equal(await prepareCrmDatabase(), true);
    await verifyCrmDatabase();
    const ready = await app.inject({ method: "GET", url: "/api/v1/readiness" });
    assert.equal(ready.statusCode, 200);
    assert.equal(ready.json().checks.crmSchema, "ok");
    const created = await app.inject({ method: "POST", url, headers, payload });
    assert.equal(created.statusCode, 201);
    assert.equal(await prepareCrmDatabase(), false, "No DDL on a current schema");
    const list = await app.inject({ method: "GET", url, headers });
    assert.equal(list.statusCode, 200);
    const items = list.json().items;
    const before = items.find((item: { id: string }) => item.id === oldId);
    const after = items.find((item: { id: string }) => item.id === created.json().id);
    assert.equal(before.clientName, "Cliente fictício anterior");
    assert.equal(before.responseDeadline, "2027-01-04");
    assert.equal(before.deadlineSource, "");
    assert.equal(after.deadlineSource, payload.deadlineSource);
    assert.equal(after.deadlineOwner, payload.deadlineOwner);
    const newLead = await app.inject({ method: "POST", url: leadUrl, headers,
      payload: { name: "Novo lead", nextContactAt: "2027-01-05", nextAction: "Confirmar atendimento" } });
    assert.equal(newLead.statusCode, 201);
    const leads = (await app.inject({ method: "GET", url: leadUrl, headers })).json().items;
    assert.equal(leads.find((lead: { id: string }) => lead.id === oldLead.rows[0].id).followUpStage, "follow_up_2");
    assert.equal(leads.find((lead: { id: string }) => lead.id === oldLead.rows[0].id).nextContactAt, null);
    assert.equal(leads.find((lead: { id: string }) => lead.id === newLead.json().id).nextContactAt, "2027-01-05");
    assert.equal(leads.find((lead: { id: string }) => lead.id === newLead.json().id).nextAction, "Confirmar atendimento");
    const cleared = await app.inject({ method: "PATCH", url: `${leadUrl}/${newLead.json().id}`, headers,
      payload: { nextContactAt: null, nextAction: "" } });
    assert.equal(cleared.statusCode, 200);
    assert.equal(cleared.json().nextContactAt, null);
    assert.equal(cleared.json().nextAction, "");
    const clientUrl = "/api/v1/crm/clients";
    const clientUpdate = await app.inject({ method: "PATCH", url: `${clientUrl}/${oldClient.rows[0].id}`, headers,
      payload: { intakeSummary: "Atendimento fictício", pendingDocuments: "Procuração" } });
    assert.equal(clientUpdate.statusCode, 200);
    assert.equal(clientUpdate.json().name, "Cliente anterior");
    assert.equal(clientUpdate.json().pendingDocuments, "Procuração");
    const linked = await app.inject({ method: "PATCH", url: `${url}/${oldId}`, headers, payload: { clientId: oldClient.rows[0].id } });
    assert.equal(linked.statusCode, 200);
    assert.equal(linked.json().responseDeadline, "2027-01-04");
    assert.equal(linked.json().clientId, oldClient.rows[0].id);
    const document = await app.inject({ method: "POST", url: "/api/v1/crm/documents", headers,
      payload: { clientId: oldClient.rows[0].id, clientName: "Cliente anterior", title: "Procuração" } });
    assert.equal(document.statusCode, 201);
    const overview = await app.inject({ method: "GET", url: `${clientUrl}/${oldClient.rows[0].id}/overview`, headers });
    assert.equal(overview.statusCode, 200);
    assert.equal(overview.json().client.intakeSummary, "Atendimento fictício");
    assert.equal(overview.json().processes[0].id, oldId);
    assert.equal(overview.json().documents[0].id, document.json().id);
  } finally {
    await app.close();
    await closeDatabase();
  }
});
