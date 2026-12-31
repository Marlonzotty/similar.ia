import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { Client } from "pg";
import { pdfDigest, signCleanReceipt } from "./modules/files/editorial-scan-receipt";

const databaseUrl = process.env.TEST_EDITORIAL_DATABASE_URL;

test("receipt upload, privacy review, single-use, stored integrity and paid client access", { skip: !databaseUrl, timeout: 120000 }, async () => {
  assert.ok(databaseUrl);
  const dbUrl = new URL(databaseUrl);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.match(dbUrl.pathname, /^\/similar_editorial_test_[a-z0-9]+$/u);
  const db = new Client({ connectionString: databaseUrl });
  await db.connect();

  const objects = new Map<string, Buffer>();
  const s3 = createServer(async (request, response) => {
    const key = new URL(request.url ?? "", "http://127.0.0.1").pathname;
    if (!key.startsWith("/editorial-fixture/editorial/")) { response.writeHead(404).end(); return; }
    if (request.method === "PUT") {
      const parts = [];
      for await (const chunk of request) parts.push(Buffer.from(chunk));
      objects.set(key, Buffer.concat(parts));
      response.writeHead(200).end();
    } else {
      const data = objects.get(key);
      if (!data) { response.writeHead(404).end(); return; }
      response.writeHead(200, { "content-type": "application/pdf", "content-length": data.length });
      response.end(request.method === "HEAD" ? undefined : data);
    }
  });
  s3.listen(0, "127.0.0.1");
  await once(s3, "listening");
  let child: ChildProcess | undefined;
  const stop = async () => {
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "exit");
    }
  };
  const keys = generateKeyPairSync("ed25519");
  const privateKey = Buffer.from(keys.privateKey.export({ type: "pkcs8", format: "pem" }));
  const publicKey = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64url");
  try {
    const address = s3.address();
    assert.ok(address && typeof address === "object");
    async function start(enableReceipt: boolean) {
      const testEnv: NodeJS.ProcessEnv = {
        ...process.env, NODE_ENV: "test", EDITORIAL_STORE: "database", DATABASE_SSL: "false",
        DATABASE_URL: databaseUrl, STORAGE_BUCKET: "editorial-fixture", STORAGE_REGION: "auto",
        STORAGE_ENDPOINT: `http://127.0.0.1:${address && typeof address === "object" ? address.port : 0}`,
        STORAGE_ACCESS_KEY: "test-only-key", STORAGE_SECRET_KEY: "test-only-secret",
        EMAIL_VERIFICATION_ENABLED: "false", AI_PROVIDER_API_KEY: "", AI_PROVIDER_FORCE_FAILURE: "true"
      };
      delete testEnv.EDITORIAL_CLAMSCAN_PATH;
      if (enableReceipt) testEnv.EDITORIAL_SCAN_PUBLIC_KEY = publicKey;
      else delete testEnv.EDITORIAL_SCAN_PUBLIC_KEY;
      const source = `import { createApp } from "./src/app.ts";
        import { hydrateImportedReports } from "./src/modules/reports/store.ts";
        import { verifyEditorialSchema } from "./src/modules/reports/editorial-repository.ts";
        await verifyEditorialSchema(); await hydrateImportedReports();
        const host=await createApp().listen({port:0,host:"127.0.0.1"});
        process.stdout.write("SCAN_READY "+host+"\\n");`;
      child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", source], {
        cwd: process.cwd(), env: testEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true
      });
      const worker = child;
      return new Promise<string>((resolve, reject) => {
        let output = "";
        worker.stderr?.on("data", (chunk) => { output += chunk; });
        worker.stdout?.on("data", (chunk) => {
          output += chunk;
          const ready = output.match(/SCAN_READY (http:\/\/127\.0\.0\.1:\d+)/u);
          if (ready) resolve(ready[1]!);
        });
        worker.once("error", reject);
        worker.once("exit", (code) => reject(new Error(`Test API exited (${code}): ${output.slice(-500)}`)));
      });
    }

    let host = await start(false);
    const request = (method: string, route: string, token?: string, body?: unknown) => fetch(`${host}/api/v1${route}`, {
      method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const login = async (role: "admin" | "client") => {
      const response = await request("POST", "/auth/login", undefined, { email: `${role}@similiaria.local`, password: `${role}123` });
      assert.equal(response.status, 200);
      return ((await response.json()) as { session: { token: string } }).session.token;
    };
    let admin = await login("admin"), client = await login("client");
    const created = await request("POST", "/admin/reports", admin, {
      title: "Laudo sintético teste recibo seguro", jobTitle: "Função fictícia", cboCode: "7152-10", cnaeCode: "41.20-4-00",
      stateCode: "MG", regionCode: "sudeste", workActivity: "Uma atividade simulada independente.",
      documentYear: 2025, documentType: "laudo", thesisType: "insalubridade", sourceName: "MARCADOR_FONTE_PRIVADA",
      technicalSummary: "Resumo totalmente fictício revisado.", conclusionText: "Conclusão totalmente fictícia.",
      harmfulAgentIds: [], isSensitive: false, hasPersonalData: false, anonymizationStatus: "sanitized", creditCost: 1
    });
    assert.equal(created.status, 201);
    const { id } = await created.json() as { id: string };
    const route = `/admin/reports/${id}`;
    const clientRoute = `/reports/${id}`;
    const bytes = Buffer.from("%PDF-1.4\nsynthetic tested PDF\n%%EOF");
    const proof = signCleanReceipt({
      version: 1, receiptId: randomUUID(), reportId: id, sha256: pdfDigest(bytes), sizeBytes: bytes.length,
      scannedAt: new Date().toISOString(), definitionsAt: new Date(Date.now() - 60000).toISOString(),
      definitionsVersion: 321, engineVersion: "1.5.5", result: "clean"
    }, privateKey);
    const file = { filename: "MARCADOR_NOME_PRIVADO.pdf", mimeType: "application/pdf", sizeBytes: bytes.length, contentBase64: bytes.toString("base64") };
    const approve = async (note = "MARCADOR_NOTA_PRIVADA") => {
      assert.equal((await request("PATCH", route, admin, { anonymizationStatus: "sanitized", hasPersonalData: false, isSensitive: false })).status, 200);
      assert.equal((await request("POST", `${route}/submit-review`, admin, {})).status, 200);
      assert.equal((await request("POST", `${route}/approve`, admin, { note })).status, 200);
    };

    // No configured scanner or trusted public key: a forged client-provided scan never becomes clean.
    assert.equal((await request("POST", `${route}/file`, admin, { ...file, scanReceipt: proof })).status, 422);
    const pending = await request("POST", `${route}/file`, admin, { ...file, scanStatus: "clean" });
    assert.equal(pending.status, 201);
    assert.equal((await pending.json() as { scanStatus: string }).scanStatus, "pending");
    await approve();
    assert.equal((await request("POST", `${route}/publish`, admin, {})).status, 409);
    assert.equal((await request("GET", clientRoute, client)).status, 403);

    await stop();
    host = await start(true);
    admin = await login("admin"); client = await login("client");
    assert.equal((await request("POST", `${route}/file`, client, { ...file, scanReceipt: proof })).status, 403);
    assert.equal((await request("POST", `${route}/file`, admin, { ...file, scanReceipt: { ...proof, reportId: "other-report" } })).status, 422);
    assert.equal((await request("POST", `${route}/file`, admin, {
      ...file, contentBase64: Buffer.from(bytes.toString().replace("tested", "forged")).toString("base64"), scanReceipt: proof
    })).status, 422);
    const uploaded = await request("POST", `${route}/file`, admin, { ...file, scanReceipt: proof });
    assert.equal(uploaded.status, 201);
    const uploadedFile = await uploaded.json() as { fileId: string; scanStatus: string };
    assert.equal(uploadedFile.scanStatus, "clean");
    const stage = await request("GET", route, admin);
    const raw = await stage.json() as { status: string; anonymizationStatus: string; file: { originalFilename: string } };
    assert.equal(raw.status, "draft");
    assert.equal(raw.anonymizationStatus, "pending");
    assert.equal(raw.file.originalFilename, file.filename);
    assert.equal((await request("POST", `${route}/file`, admin, { ...file, scanReceipt: proof })).status, 409);
    assert.equal((await request("POST", `${route}/publish`, admin, {})).status, 409);
    assert.equal((await request("POST", "/search", client, { query: "recibo seguro" })).status, 200);
    assert.equal((await request("GET", clientRoute, client)).status, 403);
    await approve();
    // Any edit after approval reopens review and anonymization, before publication is possible.
    assert.equal((await request("PATCH", route, admin, { technicalSummary: "Outro resumo fictício a revisar." })).status, 200);
    assert.equal((await request("POST", `${route}/publish`, admin, {})).status, 409);
    await approve();

    const key = `/editorial-fixture/editorial/${id}/${uploadedFile.fileId}.pdf`;
    assert.deepEqual(objects.get(key), bytes);
    const forged = Buffer.from(bytes.toString().replace("tested", "forged"));
    objects.set(key, forged);
    assert.equal((await request("POST", `${route}/publish`, admin, {})).status, 409);
    objects.set(key, bytes);
    assert.equal((await request("POST", `${route}/publish`, admin, {})).status, 200);
    const discovered = await request("POST", "/search", client, { query: "recibo seguro" });
    assert.ok((await discovered.json() as { items: Array<{ reportId: string; creditCost: number }> }).items.some((item) => item.reportId === id && item.creditCost === 1));
    assert.equal((await request("GET", `${clientRoute}/download`, client)).status, 403);
    await db.query("UPDATE credit_wallets SET balance=10 WHERE user_id='seed-client'");
    const detailResponse = await request("GET", clientRoute, client);
    assert.equal(detailResponse.status, 200);
    const detail = await detailResponse.json() as { sourceName: string; reviewNote: string | null; file: { originalFilename: string }; creditsRemaining: number };
    assert.equal(detail.creditsRemaining, 9);
    assert.equal(detail.reviewNote, null);
    assert.equal(detail.sourceName, "Acervo SimilarIA");
    assert.equal(detail.file.originalFilename, "laudo.pdf");
    assert.ok(!JSON.stringify(detail).includes("MARCADOR_"));
    const downloaded = await request("GET", `${clientRoute}/download`, client);
    assert.equal(downloaded.status, 200);
    assert.match(downloaded.headers.get("content-disposition") ?? "", /filename="laudo.pdf"/u);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
    objects.set(key, forged);
    assert.equal((await request("GET", `${clientRoute}/download`, client)).status, 503);
    objects.set(key, bytes);
    assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM editorial_audit_events WHERE payload->>'scanReceiptId'=$1", [proof.receiptId])).rows[0].n, 1);
    // The database also enforces single-use, independent of the service check.
    await assert.rejects(db.query(`INSERT INTO editorial_audit_events(id,actor_user_id,entity_id,action,payload,created_at)
      VALUES($1,'fixture',$2,'report.file.uploaded',$3::jsonb,NOW())`, [randomUUID(), id, JSON.stringify({ scanReceiptId: proof.receiptId })]), { code: "23505", constraint: "editorial_audit_scan_receipt_once_idx" });
  } finally {
    await stop();
    s3.closeAllConnections();
    await new Promise<void>((resolve) => s3.close(() => resolve()));
    await db.end();
  }
});
