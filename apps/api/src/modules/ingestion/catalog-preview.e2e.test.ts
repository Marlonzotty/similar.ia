import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "../../app";
import { env } from "../../config/env";
import { queryDatabase, closeDatabase } from "../../db/client";
import { getCreditBalance } from "../credits/repository";
import { hydrateImportedReports, resetReportsStore } from "../reports/store";

test("imported OCR preview, admin-only AI enrichment and full report credit boundary", async () => {
  const app = createApp();
  const id = randomUUID();
  const commercialId = `preview-test-${id}`;
  const originalKey = env.AI_PROVIDER_API_KEY;
  const originalFetch = globalThis.fetch;
  const text = "--- Página 1 ---\nSegredo fictício da consulente Maria Teste CPF 000.111.222-33\nData de emissão: 18/06/2020\nUF: MG\n3 - CNAE  4 - Nome empresarial\n10.11-2/01 Empresa de teste\n--- Página 2 ---\n13.1 - Periodo 13.6 - CBO 13.7 - Cód. GFIP\n01/2020 - 12/2021 123456 01\nRuído e calor foram avaliados.";
  let calls = 0;
  let invalid = true;
  try {
    await queryDatabase(
      `INSERT INTO raw_laud_documents (id, checksum_sha256, original_filename, archived_path, size_bytes,
        extracted_text, extraction_status, approval_status, commercial_status, commercial_report_id, commercial_credit_cost)
       VALUES ($1, $2, $3, 'fictional.pdf', 50, $4, 'done', 'approved', 'published', $5, 1)`,
      [id, id.replaceAll("-", "").repeat(2), "hash-Maria Teste.pdf", text, commercialId]
    );
    await hydrateImportedReports(id);
    await app.ready();
    const login = async (role: string) => {
      const response = await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email: `${role}@similiaria.local`, password: `${role}123` } });
      assert.equal(response.statusCode, 200);
      return { authorization: `Bearer ${response.json().session.token}` };
    };
    const admin = await login("admin");
    const reviewer = await login("reviewer");
    const client = await login("client");
    const search = () => app.inject({ method: "POST", url: "/api/v1/search", headers: client, payload: { filters: { cboCodes: ["1234-56"] } } });
    const beforeBalance = await getCreditBalance("seed-client");
    const before = await search();
    assert.equal(before.statusCode, 200);
    assert.equal(before.json().items[0].metadata.cnaeCode, "10.11-2/01");
    assert.equal(before.json().items[0].metadata.documentYear, 2020);
    assert.equal(before.json().items[0].metadata.preview.evidence.cboCode, 2);
    assert.equal(before.json().items[0].metadata.preview.evidence.cnaeCode, 1);
    assert.doesNotMatch(before.body, /Maria Teste|CPF|Segredo fictício|Empresa de teste|sourceHash/);
    assert.equal(await getCreditBalance("seed-client"), beforeBalance);

    const aiUrl = `/api/v1/admin/raw-reports/${id}/enrich-preview`;
    assert.equal((await app.inject({ method: "POST", url: aiUrl, headers: client })).statusCode, 403);
    assert.equal((await app.inject({ method: "POST", url: aiUrl, headers: reviewer })).statusCode, 403);
    env.AI_PROVIDER_API_KEY = "fixture-only-mock";
    globalThis.fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      calls += 1;
      assert.doesNotMatch(JSON.stringify(body), /Maria Teste|CPF|123456|10.11-2|Segredo fictício/);
      return new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ principalTheme: invalid ? "unfounded" : "noise" }) }] }] }));
    };
    assert.equal((await app.inject({ method: "POST", url: aiUrl, headers: admin })).statusCode, 502);
    assert.equal((await search()).json().items[0].metadata.preview.aiReviewed, false);
    invalid = false;
    assert.equal((await app.inject({ method: "POST", url: aiUrl, headers: admin })).statusCode, 200);
    const enriched = await search();
    assert.equal(enriched.json().items[0].title, "Laudo — menção a ruído");
    assert.equal(enriched.json().items[0].metadata.preview.aiReviewed, true);
    assert.equal((await app.inject({ method: "POST", url: aiUrl, headers: admin })).statusCode, 200);
    assert.equal(calls, 2, "same OCR should reuse reviewed preview without new provider calls");
    await hydrateImportedReports(id);
    assert.equal((await search()).json().items[0].metadata.preview.aiReviewed, true);
    const legalTopics = (headers: Record<string, string>) => app.inject({ method: "POST", url: `/api/v1/reports/${commercialId}/legal-topics`, headers, payload: { objective: "Avaliar os elementos técnicos." } });
    assert.equal((await legalTopics(client)).statusCode, 403);
    assert.equal((await app.inject({ method: "GET", url: `/api/v1/reports/${commercialId}/download`, headers: client })).statusCode, 403);
    assert.equal(await getCreditBalance("seed-client"), beforeBalance);
    assert.equal((await legalTopics(admin)).statusCode, 200);
    assert.equal((await legalTopics(reviewer)).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: `/api/v1/reports/${commercialId}`, headers: client })).statusCode, 200);
    assert.equal(await getCreditBalance("seed-client"), beforeBalance - 1);
    assert.equal((await legalTopics(client)).statusCode, 200);
    assert.equal(calls, 2, "legacy raw OCR must not go to the external legal analysis provider");
  } finally {
    env.AI_PROVIDER_API_KEY = originalKey;
    globalThis.fetch = originalFetch;
    await app.close();
    await queryDatabase("DELETE FROM raw_laud_documents WHERE id = $1", [id]);
    resetReportsStore();
    await closeDatabase();
  }
});
