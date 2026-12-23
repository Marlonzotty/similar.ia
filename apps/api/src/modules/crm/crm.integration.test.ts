import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../app";
import { resetTestState } from "../../test/test-helpers";
import { crmStore } from "./store";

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
  const { user, session } = loginResponse.json() as { user: { id: string }; session: { token: string } };
  return { app, token: session.token, userId: user.id };
}

test("usuario cria, lista e atualiza um lead do proprio CRM", async () => {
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
      nextContactAt: "2026-01-14",
      nextAction: "Confirmar atendimento",
      quotedValue: 4520
    }
  });

  assert.equal(createResponse.statusCode, 201);
  const created = createResponse.json();
  assert.equal(created.name, "Luciano");
  assert.equal(created.followUpStage, "follow_up_1");
  assert.equal(created.nextContactAt, "2026-01-14");
  assert.equal(created.nextAction, "Confirmar atendimento");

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
    payload: { followUpStage: "follow_up_2", lastContactAt: "2026-01-13", nextContactAt: null, nextAction: "" }
  });

  assert.equal(updateResponse.statusCode, 200);
  assert.equal(updateResponse.json().followUpStage, "follow_up_2");
  assert.equal(updateResponse.json().name, "Luciano");
  assert.equal(updateResponse.json().nextContactAt, null);
  assert.equal(updateResponse.json().nextAction, "");

  await app.close();
});

test("cada login tem o proprio CRM: dados de um usuario nao aparecem para outro", async () => {
  const owner = await login("admin@similiaria.local", "admin123");

  const createResponse = await owner.app.inject({
    method: "POST",
    url: "/api/v1/crm/leads",
    headers: { authorization: `Bearer ${owner.token}` },
    payload: { name: "Lead do admin", followUpStage: "follow_up_1" }
  });
  assert.equal(createResponse.statusCode, 201);
  const leadId = createResponse.json().id as string;
  await owner.app.close();

  const other = await login("client@similiaria.local", "client123");
  const auth = { authorization: `Bearer ${other.token}` };

  const listResponse = await other.app.inject({ method: "GET", url: "/api/v1/crm/leads", headers: auth });
  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.json().items.length, 0);

  const updateResponse = await other.app.inject({
    method: "PATCH",
    url: `/api/v1/crm/leads/${leadId}`,
    headers: auth,
    payload: { followUpStage: "concluido", nextContactAt: "2027-01-05", nextAction: "Não autorizado" }
  });
  assert.equal(updateResponse.statusCode, 404);

  const docResponse = await other.app.inject({ method: "GET", url: "/api/v1/crm/documents", headers: auth });
  assert.equal(docResponse.json().items.length, 0);

  await other.app.close();
});

test("qualquer perfil autenticado tem o CRM completo dentro do login", async () => {
  const { app, token } = await login("client@similiaria.local", "client123");
  const auth = { authorization: `Bearer ${token}` };

  for (const path of ["leads", "clients", "processes", "documents", "message-templates", "social-posts", "prompts", "playbook"]) {
    const response = await app.inject({ method: "GET", url: `/api/v1/crm/${path}`, headers: auth });
    assert.equal(response.statusCode, 200, `esperava 200 em ${path}`);
  }

  const createResponse = await app.inject({
    method: "POST",
    url: "/api/v1/crm/processes",
    headers: auth,
    payload: { clientName: "Hebe Camargo", court: "TJAM" }
  });
  assert.equal(createResponse.statusCode, 201);

  await app.close();
});

test("playbook e mensagens nascem semeados por login, sem misturar usuarios", async () => {
  const first = await login("reviewer@similiaria.local", "reviewer123");
  const firstAuth = { authorization: `Bearer ${first.token}` };

  const playbookResponse = await first.app.inject({ method: "GET", url: "/api/v1/crm/playbook", headers: firstAuth });
  assert.equal(playbookResponse.statusCode, 200);
  const steps = playbookResponse.json().items as Array<{ stage: string }>;
  assert.equal(steps.length, 10);
  assert.ok(steps.some((step) => step.stage === "remarketing"));

  const templatesResponse = await first.app.inject({ method: "GET", url: "/api/v1/crm/message-templates", headers: firstAuth });
  const templates = templatesResponse.json().items as Array<{ id: string; category: string }>;
  assert.ok(templates.length >= 5);
  assert.ok(templates.some((template) => template.category === "whatsapp_objecao"));

  const editResponse = await first.app.inject({
    method: "PATCH",
    url: `/api/v1/crm/message-templates/${templates[0].id}`,
    headers: firstAuth,
    payload: { title: "Modelo editado pelo reviewer" }
  });
  assert.equal(editResponse.statusCode, 200);
  await first.app.close();

  const second = await login("admin@similiaria.local", "admin123");
  const secondAuth = { authorization: `Bearer ${second.token}` };

  const secondTemplates = await second.app.inject({ method: "GET", url: "/api/v1/crm/message-templates", headers: secondAuth });
  const secondItems = secondTemplates.json().items as Array<{ title: string }>;
  assert.ok(secondItems.length >= 5);
  assert.ok(!secondItems.some((template) => template.title === "Modelo editado pelo reviewer"));

  await second.app.close();
});

test("documentos: upload e download exigem o dono do registro", async () => {
  const owner = await login("admin@similiaria.local", "admin123");
  const ownerAuth = { authorization: `Bearer ${owner.token}` };

  const createResponse = await owner.app.inject({
    method: "POST",
    url: "/api/v1/crm/documents",
    headers: ownerAuth,
    payload: { clientName: "Cliente A", title: "Documento para upload" }
  });
  assert.equal(createResponse.statusCode, 201);
  const documentId = createResponse.json().id as string;
  await owner.app.close();

  const stranger = await login("client@similiaria.local", "client123");
  const strangerAuth = { authorization: `Bearer ${stranger.token}` };
  const pdf = Buffer.from("%PDF-1.7 teste");
  const payload = {
    filename: "doc.pdf",
    mimeType: "application/pdf",
    sizeBytes: pdf.byteLength,
    contentBase64: pdf.toString("base64")
  };

  const strangerUpload = await stranger.app.inject({
    method: "POST",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: strangerAuth,
    payload
  });
  assert.equal(strangerUpload.statusCode, 404);

  const strangerDownload = await stranger.app.inject({
    method: "GET",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: strangerAuth
  });
  assert.equal(strangerDownload.statusCode, 404);
  await stranger.app.close();

  const ownerAgain = await login("admin@similiaria.local", "admin123");
  const ownerAgainAuth = { authorization: `Bearer ${ownerAgain.token}` };

  const invalidUpload = await ownerAgain.app.inject({
    method: "POST",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: ownerAgainAuth,
    payload: { ...payload, contentBase64: "nao-e-base64-valido!!!" }
  });
  assert.equal(invalidUpload.statusCode, 400);

  const mismatchedUpload = await ownerAgain.app.inject({
    method: "POST",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: ownerAgainAuth,
    payload: { ...payload, filename: "doc.jpg" }
  });
  assert.equal(mismatchedUpload.statusCode, 400);
  assert.match(mismatchedUpload.json().message, /extensão/);

  const noStorageUpload = await ownerAgain.app.inject({
    method: "POST",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: ownerAgainAuth,
    payload
  });
  assert.equal(noStorageUpload.statusCode, 503);
  assert.equal(noStorageUpload.json().message, "Armazenamento de arquivos não configurado");

  const pendingDownload = await ownerAgain.app.inject({
    method: "GET",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: ownerAgainAuth
  });
  assert.equal(pendingDownload.statusCode, 410);

  // Simulate an existing attachment while the explicit CRM bucket is unavailable.
  assert.ok(await crmStore.attachDocument(ownerAgain.userId, documentId, "r2://test-crm/attachment.pdf"));
  const noStorageDownload = await ownerAgain.app.inject({
    method: "GET",
    url: `/api/v1/crm/documents/${documentId}/file`,
    headers: ownerAgainAuth
  });
  assert.equal(noStorageDownload.statusCode, 503);
  assert.equal(noStorageDownload.json().message, "Armazenamento de arquivos não configurado");

  await ownerAgain.app.close();
});

test("atualizar item inexistente retorna 404", async () => {
  const { app, token } = await login("admin@similiaria.local", "admin123");

  const response = await app.inject({
    method: "PATCH",
    url: `/api/v1/crm/clients/${crypto.randomUUID()}`,
    headers: { authorization: `Bearer ${token}` },
    payload: { status: "ativo" }
  });

  assert.equal(response.statusCode, 404);

  const invalidId = await app.inject({
    method: "PATCH",
    url: "/api/v1/crm/clients/nao-existe",
    headers: { authorization: `Bearer ${token}` },
    payload: { status: "ativo" }
  });

  assert.equal(invalidId.statusCode, 400);

  await app.close();
});

test("metadados de documento nao aceitam referencias de armazenamento", async () => {
  const { app, token } = await login("client@similiaria.local", "client123");
  const headers = { authorization: `Bearer ${token}` };
  const input = { clientName: "Cliente de teste", title: "Documento de teste" };
  try {
    const response = await app.inject({ method: "POST", url: "/api/v1/crm/documents", payload: input, headers });
    assert.equal(response.statusCode, 201);
    const document = response.json();
    assert.equal(document.hasFile, false);
    assert.equal(Object.hasOwn(document, "fileUrl"), false);
    const unexpected = await app.inject({
      method: "PATCH", url: `/api/v1/crm/documents/${document.id}`,
      payload: { fileUrl: "invalid-placeholder" }, headers
    });
    assert.equal(unexpected.statusCode, 400);
  } finally { await app.close(); }
});

test("processos guardam fonte e responsável opcionais junto do prazo", async (t) => {
  const { app, token } = await login("admin@similiaria.local", "admin123");
  t.after(() => app.close());
  const headers = { authorization: `Bearer ${token}` };
  const url = "/api/v1/crm/processes";
  const created = await app.inject({
    method: "POST", url, headers,
    payload: { clientName: "Cliente fictício", responseDeadline: "2027-01-04", deadlineSource: "Intimação 12", deadlineOwner: "Contencioso" }
  });
  assert.equal(created.statusCode, 201);
  const id = created.json().id;
  const updated = await app.inject({
    method: "PATCH", url: `${url}/${id}`, headers, payload: { deadlineOwner: "" }
  });
  assert.equal(updated.statusCode, 200);
  const list = await app.inject({ method: "GET", url, headers });
  const [item] = list.json().items;
  assert.equal(item.responseDeadline, "2027-01-04");
  assert.equal(item.deadlineSource, "Intimação 12");
  assert.equal(item.deadlineOwner, "");
});

test("leads rejeitam datas inválidas e ações muito longas", async () => {
  const { app, token } = await login("client@similiaria.local", "client123");
  try {
    for (const payload of [
      { name: "Teste", nextContactAt: "2026-02-30" },
      { name: "Teste", nextAction: "a".repeat(301) }
    ]) {
      const response = await app.inject({ method: "POST", url: "/api/v1/crm/leads", headers: { authorization: `Bearer ${token}` }, payload });
      assert.equal(response.statusCode, 400);
    }
  } finally { await app.close(); }
});

test("ficha reúne vínculos explícitos e protege IDs de outros usuários", async () => {
  const owner = await login("admin@similiaria.local", "admin123");
  const other = await login("client@similiaria.local", "client123");
  try {
    const headers = { authorization: `Bearer ${owner.token}` };
    const foreignHeaders = { authorization: `Bearer ${other.token}` };
    const create = (section: string, payload: object, auth = headers) =>
      owner.app.inject({ method: "POST", url: `/api/v1/crm/${section}`, headers: auth, payload });
    const client = await create("clients", { name: "Cliente fictício", intakeSummary: "Atendimento inicial", pendingDocuments: "Procuração" });
    assert.equal(client.statusCode, 201);
    const id = client.json().id;
    const homonym = await create("clients", { name: "Cliente fictício" });
    assert.equal(homonym.statusCode, 201);
    const process = await create("processes", { clientId: id, clientName: "Nome desatualizado", caseNumber: "TESTE-001" });
    const doc = await create("documents", { clientId: id, clientName: "Nome desatualizado", title: "Procuração" });
    const legacy = await create("documents", { clientName: "Cliente fictício", title: "Sem vínculo" });
    assert.equal(process.statusCode, 201);
    assert.equal(doc.statusCode, 201);
    assert.equal(legacy.statusCode, 201);
    assert.equal(process.json().clientName, "Cliente fictício");
    assert.equal(doc.json().clientName, "Cliente fictício");
    assert.equal(doc.json().clientId, id);
    const path = `/api/v1/crm/clients/${id}/overview`;
    const overview = await owner.app.inject({ method: "GET", url: path, headers });
    assert.equal(overview.statusCode, 200);
    assert.equal(overview.json().client.pendingDocuments, "Procuração");
    assert.equal(overview.json().client.intakeSummary, "Atendimento inicial");
    assert.deepEqual(overview.json().processes.map((p: { id: string }) => p.id), [process.json().id]);
    assert.deepEqual(overview.json().documents.map((d: { id: string }) => d.id), [doc.json().id]);
    assert.equal(Object.hasOwn(overview.json().documents[0], "fileUrl"), false);
    assert.equal((await other.app.inject({ method: "GET", url: path, headers: foreignHeaders })).statusCode, 404);
    assert.equal((await owner.app.inject({ method: "GET", url: path })).statusCode, 401);
    for (const section of ["processes", "documents"]) {
      const data = section === "processes" ? { caseNumber: "OUTRO" } : { title: "Outro" };
      const rejected = await create(section, { ...data, clientName: "Outro", clientId: id }, foreignHeaders);
      assert.equal(rejected.statusCode, 404);
      const unrelated = await create(section, { ...data, clientName: "Outro" }, foreignHeaders);
      assert.equal(unrelated.statusCode, 201);
      const patch = await other.app.inject({ method: "PATCH", url: `/api/v1/crm/${section}/${unrelated.json().id}`, headers: foreignHeaders, payload: { clientId: id } });
      assert.equal(patch.statusCode, 404);
    }
    const linkedOld = await owner.app.inject({ method: "PATCH", url: `/api/v1/crm/documents/${legacy.json().id}`, headers, payload: { clientId: homonym.json().id } });
    assert.equal(linkedOld.statusCode, 200);
    assert.equal(linkedOld.json().clientId, homonym.json().id);
    const unlink = await owner.app.inject({ method: "PATCH", url: `/api/v1/crm/documents/${linkedOld.json().id}`, headers, payload: { clientId: null } });
    assert.equal(unlink.statusCode, 200);
    assert.equal(unlink.json().clientId, null);
  } finally { await owner.app.close(); await other.app.close(); }
});

test("modelos de prompt são privados e preservam variáveis reutilizáveis", async () => {
  const owner = await login("admin@similiaria.local", "admin123");
  const other = await login("client@similiaria.local", "client123");
  try {
    const headers = { authorization: `Bearer ${owner.token}` };
    const otherHeaders = { authorization: `Bearer ${other.token}` };
    const payload = { title: "Modelo jurídico", purpose: "Revisão", content: "Analise {{fatos}} para {{objetivo}}" };
    const created = await owner.app.inject({ method: "POST", url: "/api/v1/crm/prompts", headers, payload });
    assert.equal(created.statusCode, 201);
    const id = created.json().id;
    const list = await owner.app.inject({ method: "GET", url: "/api/v1/crm/prompts", headers });
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().items.find((item: { id: string }) => item.id === id).content, payload.content);
    const otherList = await other.app.inject({ method: "GET", url: "/api/v1/crm/prompts", headers: otherHeaders });
    assert.equal(otherList.statusCode, 200);
    assert.ok(!otherList.json().items.some((item: { id: string }) => item.id === id));
    const unauthorized = await other.app.inject({ method: "PATCH", url: `/api/v1/crm/prompts/${id}`, headers: otherHeaders, payload: { content: "alterado" } });
    assert.equal(unauthorized.statusCode, 404);
    const updated = await owner.app.inject({ method: "PATCH", url: `/api/v1/crm/prompts/${id}`, headers, payload: { content: "Revisar {{documento}}" } });
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().content, "Revisar {{documento}}");
  } finally { await owner.app.close(); await other.app.close(); }
});
