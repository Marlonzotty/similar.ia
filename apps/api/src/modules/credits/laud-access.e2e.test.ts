import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { Client } from "pg";

const databaseUrl = process.env.TEST_LAUD_CREDIT_DATABASE_URL;

test("one acquisition per user/report, concurrent GETs, reload and download at zero balance", { skip: !databaseUrl, timeout: 90000 }, async () => {
  assert.ok(databaseUrl);
  const url = new URL(databaseUrl);
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/similar_credit_test_[a-z0-9]+$/u);
  const db = new Client({ connectionString: databaseUrl });
  await db.connect();
  const ids = { first: randomUUID(), second: randomUUID(), historical: randomUUID(), racer: randomUUID(), newBuyer: randomUUID() };
  const reports = [randomUUID(), randomUUID()];
  const fileId = randomUUID();
  const bytes = Buffer.from("%PDF-1.4\nsynthetic credit fixture\n%%EOF");
  const key = "editorial/" + reports[0] + "/" + fileId + ".pdf";
  const s3 = createServer((request, response) => {
    if (new URL(request.url ?? "", "http://127.0.0.1").pathname !== "/credit-fixture/" + key) {
      response.writeHead(404).end(); return;
    }
    response.writeHead(200, { "content-type": "application/pdf", "content-length": bytes.length });
    response.end(request.method === "HEAD" ? undefined : bytes);
  });
  s3.listen(0, "127.0.0.1");
  await once(s3, "listening");
  const address = s3.address();
  assert.ok(address && typeof address === "object");
  Object.assign(process.env, {
    NODE_ENV: "test", EDITORIAL_STORE: "database", DATABASE_SSL: "false", DATABASE_URL: databaseUrl,
    STORAGE_BUCKET: "credit-fixture", STORAGE_REGION: "auto", STORAGE_ENDPOINT: "http://127.0.0.1:" + address.port,
    STORAGE_ACCESS_KEY: "fixture-only", STORAGE_SECRET_KEY: "fixture-only",
    EMAIL_VERIFICATION_ENABLED: "false", AI_PROVIDER_API_KEY: "", AI_PROVIDER_FORCE_FAILURE: "true", CRM_ENABLED: "false"
  });
  delete process.env.EDITORIAL_CLAMSCAN_PATH;
  const { createApp } = await import("../../app.js");
  const { createSession } = await import("../auth/store.js");
  const { closeDatabase } = await import("../../db/client.js");
  const { grantCredits } = await import("./repository.js");
  const { verifyEditorialSchema } = await import("../reports/editorial-repository.js");
  const app = createApp();
  try {
    await verifyEditorialSchema();
    for (const [role, id] of Object.entries(ids)) {
      await db.query("INSERT INTO app_users(id,name,email,password_hash,email_verified) VALUES($1,'Fixture',$2,'fixture',true)", [id, id + "@fixture.test"]);
      await db.query("INSERT INTO credit_wallets(user_id,balance) VALUES($1,$2)", [id, role === "first" || role === "racer" ? 1 : 0]);
    }
    const now = new Date().toISOString();
    for (const id of reports) {
      const snapshot = {
        id, title: "Laudo sintético aquisição " + id, jobTitle: "Função fictícia", cboCode: "7152-10", cnaeCode: "41.20-4-00",
        stateCode: "MG", regionCode: "sudeste", workActivity: "Atividade ocupacional fictícia.", documentYear: 2025,
        documentType: "laudo", thesisType: "insalubridade", sourceName: "Fixture", technicalSummary: "Resumo técnico fictício.",
        conclusionText: "Conclusão fictícia.", harmfulAgentIds: [], status: "published", isSensitive: false, hasPersonalData: false,
        anonymizationStatus: "sanitized", createdBy: "fixture", reviewedBy: "fixture", publishedAt: now, archivedAt: null,
        reviewNote: null, qualityScore: null, qualityNotes: null, creditCost: 1, createdAt: now, updatedAt: now,
        file: { uploaded: true, malwareScanStatus: "clean", id: fileId, originalFilename: "fixture.pdf", mimeType: "application/pdf",
          sizeBytes: bytes.length }
      };
      await db.query("INSERT INTO editorial_reports(id,snapshot,pdf_object_key) VALUES($1,$2::jsonb,$3)", [id, JSON.stringify(snapshot), "editorial/" + id + "/" + fileId + ".pdf"]);
    }
    const tokens = Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, createSession(id).token])) as Record<keyof typeof ids, string>;
    const get = (user: keyof typeof ids, path: string, token = tokens[user]) => app.inject({
      method: "GET", url: "/api/v1/reports/" + path, headers: { authorization: "Bearer " + token }
    });
    const ledger = async (user: keyof typeof ids, reportId = reports[0]) => (await db.query(
      "SELECT COUNT(*)::int AS count, COALESCE(SUM(amount),0)::int AS amount FROM credit_transactions WHERE user_id=$1 AND laud_id=$2 AND kind='consumption'",
      [ids[user], reportId])).rows[0];
    const access = async (user: keyof typeof ids, reportId = reports[0]) => (await db.query(
      "SELECT credit_cost,access_count,total_credits_spent FROM user_laud_access WHERE user_id=$1 AND laud_id=$2", [ids[user], reportId])).rows[0];
    const balance = async (user: keyof typeof ids) => (await db.query("SELECT balance FROM credit_wallets WHERE user_id=$1", [ids[user]])).rows[0].balance;
    assert.equal((await get("first", reports[0] + "/download")).statusCode, 403);
    assert.equal((await get("second", reports[0])).statusCode, 402);
    assert.equal((await get("second", reports[0] + "/download")).statusCode, 403);
    assert.deepEqual(await ledger("second"), { count: 0, amount: 0 });
    assert.equal(await access("second"), undefined);
    assert.equal(await balance("second"), 0);

    // Both first opens race with just one available credit. Both succeed, only one pays.
    const pair = await Promise.all([get("first", reports[0]), get("first", reports[0])]);
    assert.deepEqual(pair.map(response => response.statusCode), [200, 200]);
    assert.deepEqual(pair.map(response => response.json().creditsCharged).sort(), [0, 1]);
    assert.ok(pair.every(response => response.json().creditsRemaining === 0));
    assert.deepEqual(await ledger("first"), { count: 1, amount: -1 });
    assert.deepEqual(await access("first"), { credit_cost: 1, access_count: 2, total_credits_spent: 1 });
    assert.equal(await balance("first"), 0);
    // New session simulates reload after authentication. Access unlock is persisted in PostgreSQL.
    const reload = await get("first", reports[0], createSession(ids.first).token);
    assert.equal(reload.statusCode, 200);
    assert.equal(reload.json().creditsCharged, 0);
    assert.equal(reload.json().creditsRemaining, 0);
    for (let i = 0; i < 2; i++) {
      const downloaded = await get("first", reports[0] + "/download");
      assert.equal(downloaded.statusCode, 200);
      assert.deepEqual(downloaded.rawPayload, bytes);
    }
    assert.deepEqual(await ledger("first"), { count: 1, amount: -1 });
    assert.deepEqual(await access("first"), { credit_cost: 1, access_count: 3, total_credits_spent: 1 });

    // Insufficient funds for a different laudo, even though the user bought the first.
    assert.equal((await get("first", reports[1])).statusCode, 402);
    assert.equal(await access("first", reports[1]), undefined);
    assert.deepEqual(await ledger("first", reports[1]), { count: 0, amount: 0 });
    // Another user's purchase doesn't confer access.
    assert.equal((await get("second", reports[0])).statusCode, 402);
    await grantCredits(ids.second, 1, "Synthetic fixture");
    assert.equal((await get("second", reports[0])).json().creditsCharged, 1);
    assert.deepEqual(await ledger("second"), { count: 1, amount: -1 });
    assert.equal(await balance("second"), 0);
    assert.equal((await get("second", reports[0] + "/download")).statusCode, 200);

    // Concurrent purchases of distinct reports cannot overspend the same wallet.
    const distinctRace = await Promise.all([get("racer", reports[0]), get("racer", reports[1])]);
    assert.deepEqual(distinctRace.map(response => response.statusCode).sort(), [200, 402]);
    assert.equal((await ledger("racer", reports[0])).count + (await ledger("racer", reports[1])).count, 1);
    assert.equal(await balance("racer"), 0);

    // Historical purchases and double-charge records are not rewritten, refunded or repriced.
    await db.query("INSERT INTO user_laud_access(user_id,laud_id,credit_cost,access_count,total_credits_spent) VALUES($1,$2,2,2,4)", [ids.historical, reports[0]]);
    await db.query("INSERT INTO credit_transactions(user_id,laud_id,kind,amount,balance_before,balance_after,description) VALUES($1,$2,'consumption',-2,4,2,'history'),($1,$2,'consumption',-2,2,0,'history')", [ids.historical, reports[0]]);
    const historyBefore = (await db.query("SELECT * FROM credit_transactions WHERE user_id=$1 ORDER BY id", [ids.historical])).rows;
    const historical = await get("historical", reports[0]);
    assert.equal(historical.statusCode, 200);
    assert.equal(historical.json().creditsCharged, 0);
    assert.equal(await balance("historical"), 0);
    assert.deepEqual(await access("historical"), { credit_cost: 2, access_count: 3, total_credits_spent: 4 });
    assert.deepEqual((await db.query("SELECT * FROM credit_transactions WHERE user_id=$1 ORDER BY id", [ids.historical])).rows, historyBefore);

    // Same report ID republished at a different price remains unlocked. New buyers still pay current price.
    await db.query("UPDATE editorial_reports SET snapshot=jsonb_set(snapshot,'{creditCost}','3'::jsonb) WHERE id=$1", [reports[0]]);
    const repriced = await get("first", reports[0]);
    assert.equal(repriced.statusCode, 200);
    assert.equal(repriced.json().creditCost, 3);
    assert.equal(repriced.json().creditsCharged, 0);
    assert.deepEqual(await ledger("first"), { count: 1, amount: -1 });
    assert.deepEqual(await access("first"), { credit_cost: 1, access_count: 4, total_credits_spent: 1 });
    assert.equal((await get("newBuyer", reports[0])).statusCode, 402);
    await grantCredits(ids.newBuyer, 3, "Synthetic fixture");
    assert.equal((await get("newBuyer", reports[0])).json().creditsCharged, 3);
    assert.deepEqual(await ledger("newBuyer"), { count: 1, amount: -3 });
    assert.equal(await balance("newBuyer"), 0);
    // A report with a new ID is independent.
    await grantCredits(ids.first, 1, "Synthetic fixture");
    const different = await get("first", reports[1]);
    assert.equal(different.statusCode, 200);
    assert.equal(different.json().creditsCharged, 1);
    assert.deepEqual(await ledger("first", reports[1]), { count: 1, amount: -1 });
    assert.equal(await balance("first"), 0);
    // Removing publication still blocks even acquired reports.
    await db.query("UPDATE editorial_reports SET snapshot=jsonb_set(snapshot,'{status}','\"draft\"'::jsonb) WHERE id=$1", [reports[0]]);
    assert.equal((await get("first", reports[0])).statusCode, 403);
    assert.equal((await get("first", reports[0] + "/download")).statusCode, 403);
    assert.deepEqual(await ledger("first"), { count: 1, amount: -1 });
  } finally {
    await app.close();
    await closeDatabase();
    await db.end();
    s3.closeAllConnections();
    await new Promise<void>(resolve => s3.close(() => resolve()));
  }
});