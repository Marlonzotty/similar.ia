import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../app";
import { resetTestState } from "../../test/test-helpers";

test.beforeEach(() => {
  resetTestState();
});

async function login(email: string, password: string) {
  const app = createApp();
  await app.ready();

  const loginResponse = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: { email, password }
  });

  assert.equal(loginResponse.statusCode, 200);
  const token = loginResponse.json().session.token as string;
  return { app, token };
}

test("admin cria, lista e atualiza um lead do CRM", async () => {
  const { app, token } = await login("admin@similiaria.local", "admin123");

  const createResponse = await app.inject({
    method: "POST",
    url: "/api/v1/crm/leads",
    headers: { authorization: `Bearer ${token}` },
    payload: {
      name: "Luciano",
      firstContactAt: "2026-01-02",
      phone: "(11) 00000-0000",
      practiceArea: "Reparadora",
      source: "Indicação",
      followUpStage: "follow_up_1",
      quotedValue: 4520
    }
  });

  assert.equal(createResponse.statusCode, 201);
  const created = createResponse.json();
  assert.equal(created.name, "Luciano");
  assert.equal(created.followUpStage, "follow_up_1");

  const listResponse = await app.inject({
    method: "GET",
    url: "/api/v1/crm/leads",
    headers: { authorization: `Bearer ${token}` }
  });

  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.json().items.length, 1);

  const updateResponse = await app.inject({
    method: "PATCH",
    url: `/api/v1/crm/leads/${created.id}`,
    headers: { authorization: `Bearer ${token}` },
    payload: { followUpStage: "follow_up_2", lastContactAt: "2026-01-13" }
  });

  assert.equal(updateResponse.statusCode, 200);
  assert.equal(updateResponse.json().followUpStage, "follow_up_2");
  assert.equal(updateResponse.json().name, "Luciano");

  await app.close();
});

test("cliente autenticado le o CRM mas nao pode criar registros", async () => {
  const { app, token } = await login("client@similiaria.local", "client123");

  const listResponse = await app.inject({
    method: "GET",
    url: "/api/v1/crm/processes",
    headers: { authorization: `Bearer ${token}` }
  });

  assert.equal(listResponse.statusCode, 200);

  const createResponse = await app.inject({
    method: "POST",
    url: "/api/v1/crm/processes",
    headers: { authorization: `Bearer ${token}` },
    payload: { clientName: "Hebe Camargo", court: "TJAM" }
  });

  assert.equal(createResponse.statusCode, 403);

  await app.close();
});

test("playbook do escritorio inteligente nasce com as etapas do video", async () => {
  const { app, token } = await login("reviewer@similiaria.local", "reviewer123");

  const listResponse = await app.inject({
    method: "GET",
    url: "/api/v1/crm/playbook",
    headers: { authorization: `Bearer ${token}` }
  });

  assert.equal(listResponse.statusCode, 200);
  const items = listResponse.json().items as Array<{ stage: string; title: string }>;
  assert.equal(items.length, 10);
  const stages = items.map((item) => item.stage);
  assert.ok(stages.includes("primeiro_contato"));
  assert.ok(stages.includes("audiencia_instrucao"));
  assert.ok(stages.includes("remarketing"));

  const templatesResponse = await app.inject({
    method: "GET",
    url: "/api/v1/crm/message-templates",
    headers: { authorization: `Bearer ${token}` }
  });

  assert.equal(templatesResponse.statusCode, 200);
  const templates = templatesResponse.json().items as Array<{ category: string }>;
  assert.ok(templates.length >= 5);
  assert.ok(templates.some((template) => template.category === "whatsapp_objecao"));

  await app.close();
});

test("atualizar item inexistente retorna 404", async () => {
  const { app, token } = await login("admin@similiaria.local", "admin123");

  const response = await app.inject({
    method: "PATCH",
    url: "/api/v1/crm/clients/nao-existe",
    headers: { authorization: `Bearer ${token}` },
    payload: { status: "ativo" }
  });

  assert.equal(response.statusCode, 404);

  await app.close();
});
