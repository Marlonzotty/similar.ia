import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";
import { Client } from "pg";
import { pdfDigest, signCleanReceipt, verifyCleanReceipt } from "./modules/files/editorial-scan-receipt";

const databaseUrl = process.env.TEST_EDITORIAL_DATABASE_URL;
const scanner = process.env.TEST_EDITORIAL_CLAMSCAN_PATH;
const execute = promisify(execFile);

// Minimal valid, one-page PDF with exclusively invented ASCII contents.
function syntheticPdf(text: string) {
  assert.match(text, /^[a-zA-Z0-9 ._-]+$/u);
  const stream = "BT /F1 12 Tf 72 700 Td (" + text + ") Tj ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "endstream"
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, data] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += (index + 1) + " 0 obj\n" + data + "\nendobj\n";
  }
  const xref = Buffer.byteLength(pdf);
  pdf += "xref\n0 " + offsets.length + "\n0000000000 65535 f \n";
  pdf += offsets.slice(1).map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("");
  pdf += "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(pdf);
}

test("worker import to explicitly published editorial PDF with separate admin, one opening and repeated downloads", { skip: !databaseUrl, timeout: 180000 }, async () => {
  assert.ok(databaseUrl);
  const dbUrl = new URL(databaseUrl);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.match(dbUrl.pathname, /^\/similar_editorial_test_[a-z0-9]+$/u);
  if (scanner) assert.ok(isAbsolute(scanner), "test scanner must be an absolute trusted local path");
  const db = new Client({ connectionString: databaseUrl });
  await db.connect();
  const objects = new Map<string, Buffer>();
  const rawReads: string[] = [];
  const bucket = "editorial-fixture";
  const s3 = createServer(async (request, response) => {
    const key = new URL(request.url ?? "", "http://127.0.0.1").pathname;
    if (!key.startsWith("/" + bucket + "/editorial/") && !key.startsWith("/" + bucket + "/imported-docling/")) {
      response.writeHead(404).end(); return;
    }
    if (request.method === "PUT") {
      if (request.headers["if-none-match"] === "*" && objects.has(key)) { response.writeHead(412).end(); return; }
      const parts: Buffer[] = [];
      for await (const chunk of request) parts.push(Buffer.from(chunk));
      objects.set(key, Buffer.concat(parts));
      response.writeHead(200).end();
    } else {
      const data = objects.get(key);
      if (!data) { response.writeHead(404).end(); return; }
      if (key.includes("/imported-docling/")) rawReads.push(key);
      response.writeHead(200, { "content-type": "application/pdf", "content-length": data.length });
      response.end(request.method === "HEAD" ? undefined : data);
    }
  });
  s3.listen(0, "127.0.0.1");
  await once(s3, "listening");
  const address = s3.address();
  assert.ok(address && typeof address === "object");
  const endpoint = "http://127.0.0.1:" + address.port;
  const keypair = generateKeyPairSync("ed25519");
  const privateKey = Buffer.from(keypair.privateKey.export({ type: "pkcs8", format: "pem" }));
  const publicKey = keypair.publicKey.export({ type: "spki", format: "der" }).toString("base64url");
  Object.assign(process.env, {
    NODE_ENV: "test", EDITORIAL_STORE: "database", DATABASE_SSL: "false", DATABASE_URL: databaseUrl,
    STORAGE_BUCKET: bucket, STORAGE_REGION: "auto", STORAGE_ENDPOINT: endpoint,
    STORAGE_ACCESS_KEY: "synthetic-only", STORAGE_SECRET_KEY: "synthetic-only", EDITORIAL_SCAN_PUBLIC_KEY: publicKey,
    EMAIL_VERIFICATION_ENABLED: "false", AI_PROVIDER_API_KEY: "", AI_PROVIDER_FORCE_FAILURE: "true"
  });
  delete process.env.EDITORIAL_CLAMSCAN_PATH;
  // Imports after explicitly replacing DB/storage/AI config. Only the import storage boundary is simulated:
  // real worker routes, reservations, OCR ingestion, DB approval, review, search, credit and download handlers.
  const { default: Fastify } = await import("fastify");
  const { registerAuthPlugin } = await import("./modules/auth/plugin.js");
  const { createSession } = await import("./modules/auth/store.js");
  const { registerImportRoutesWithStorage } = await import("./modules/ingestion/import-routes.js");
  const { importObjectKey } = await import("./modules/ingestion/import-storage.js");
  const { registerIngestionRoutes } = await import("./modules/ingestion/routes.js");
  const { registerReportRoutes } = await import("./modules/reports/routes.js");
  const { registerFileRoutes } = await import("./modules/files/routes.js");
  const { registerReviewRoutes } = await import("./modules/review/routes.js");
  const { registerSearchRoutes } = await import("./modules/search/routes.js");
  const { verifyEditorialSchema } = await import("./modules/reports/editorial-repository.js");
  const { hydrateImportedReports } = await import("./modules/reports/store.js");
  const { closeDatabase } = await import("./db/client.js");
  const app = Fastify({ bodyLimit: 22 * 1024 * 1024, logger: false });
  const scratch = await mkdtemp(join(tmpdir(), "editorial-import-fixture-"));
  try {
    await verifyEditorialSchema();
    await hydrateImportedReports();
    registerAuthPlugin(app);
    await registerImportRoutesWithStorage(app, {
      sign: async (checksum, size) => ({
        url: endpoint + "/" + bucket + "/" + importObjectKey(checksum),
        headers: { "content-type": "application/pdf", "content-length": String(size), "if-none-match": "*" }
      }),
      verify: async (checksum, size) => {
        const key = importObjectKey(checksum);
        const response = await fetch(endpoint + "/" + bucket + "/" + key);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!response.ok || response.headers.get("content-type") !== "application/pdf" ||
            bytes.length !== size || pdfDigest(bytes) !== checksum) throw Error("Synthetic storage mismatch");
        return "r2://" + bucket + "/" + key;
      }
    });
    await app.register(registerIngestionRoutes);
    await app.register(registerReportRoutes);
    await app.register(registerFileRoutes);
    await app.register(registerReviewRoutes);
    await app.register(registerSearchRoutes);

    const ids = { editor: randomUUID(), approver: randomUUID(), client: randomUUID() };
    for (const [role, id] of Object.entries(ids)) {
      await db.query("INSERT INTO app_users(id,name,email,password_hash,email_verified) VALUES($1,'Fixture',$2,'fixture',true)", [id, id + "@fixture.test"]);
      if (role !== "client") await db.query("INSERT INTO app_user_staff(user_id,role) VALUES($1,'admin')", [id]);
    }
    const editor = createSession(ids.editor).token, approver = createSession(ids.approver).token, client = createSession(ids.client).token;
    const request = (method: "GET" | "POST" | "PATCH", url: string, token: string, payload?: object) =>
      app.inject({ method, url: "/api/v1" + url, headers: { authorization: "Bearer " + token }, payload });
    const jobResponse = await request("POST", "/admin/import-jobs", editor, { autoPublishCreditCost: null });
    assert.equal(jobResponse.statusCode, 201);
    const job = jobResponse.json() as { id: string; token: string; autoPublishCreditCost: number | null };
    assert.equal(job.autoPublishCreditCost, null);
    assert.equal((await db.query("SELECT auto_publish_credit_cost FROM raw_laud_import_jobs WHERE id=$1", [job.id])).rows[0].auto_publish_credit_cost, null);

    const raw = syntheticPdf("RAW PRIVATE MARKER Synthetic occupation technical assessment " + randomUUID());
    const checksum = pdfDigest(raw);
    const reservationResponse = await request("POST", "/import-jobs/reserve", job.token, {
      checksum, size: raw.length, filename: "RAW_PRIVATE_MARKER.pdf", sourceKey: "synthetic-" + randomUUID()
    });
    assert.equal(reservationResponse.statusCode, 200);
    const reservation = reservationResponse.json() as { kind: string; reservationId: string; upload: { url: string; headers: Record<string, string> } };
    assert.equal(reservation.kind, "reserved");
    assert.ok(reservation.upload.url.startsWith(endpoint + "/"));
    const put = await fetch(reservation.upload.url, { method: "PUT", headers: reservation.upload.headers, body: new Uint8Array(raw) });
    assert.equal(put.status, 200);
    const text = "CBO: 7825-10\nCNAE: 10.11-2/01\nLaudo ficticio com texto tecnico suficiente para conferencia e analise de exposicao a ruido. RAW_PRIVATE_MARKER. Nenhuma informacao pessoal verdadeira.";
    const complete = await request("POST", "/import-jobs/complete", job.token, { reservationId: reservation.reservationId,
      pages: [{ pageNumber: 1, text, characterCount: text.length, alphanumericRatio: 0.85, qualityStatus: "textual" }] });
    assert.equal(complete.statusCode, 200);
    const result = complete.json() as { kind: string; documentId: string; ocrStatus: string };
    assert.equal(result.kind, "imported");
    assert.equal(result.ocrStatus, "done");
    let rawRecord = (await db.query("SELECT * FROM raw_laud_documents WHERE id=$1", [result.documentId])).rows[0];
    assert.equal(rawRecord.approval_status, "pending");
    assert.equal(rawRecord.commercial_status, "draft");
    assert.equal(rawRecord.metadata_json.catalogPreview.cboCode, "7825-10");
    const id = rawRecord.commercial_report_id as string;
    assert.ok(id);
    const adminRoute = "/admin/reports/" + id, clientRoute = "/reports/" + id;
    const reportState = async () => (await request("GET", adminRoute, editor)).json();
    const draft = await reportState();
    assert.equal(draft.id, id);
    assert.equal(draft.status, "draft");
    assert.equal(draft.createdBy, ids.editor);
    assert.equal(draft.hasPersonalData, true);
    assert.equal(draft.file.uploaded, false);
    // Null import policy means default 1 credit, then persist explicit price with reviewed metadata.
    assert.equal(draft.creditCost ?? 1, 1);
    const query = "Avaliacao ficticia de ruido " + randomUUID().slice(0, 8);
    const hidden = async () => {
      const search = await request("POST", "/search", client, { query });
      assert.equal(search.statusCode, 200);
      assert.ok(!search.json().items.some((item: { reportId: string }) => item.reportId === id));
      assert.equal((await request("GET", clientRoute, client)).statusCode, 403);
      assert.equal((await request("GET", clientRoute + "/download", client)).statusCode, 403);
    };
    await hidden();
    assert.equal((await request("POST", adminRoute + "/publish", editor, {})).statusCode, 409);
    assert.equal((await request("POST", "/admin/raw-reports/" + result.documentId + "/approve", approver, {})).statusCode, 200);
    await hidden(); // Approving the original is not publishing it.

    const finalPdf = syntheticPdf("Synthetic reviewed noise exposure technical evidence only");
    assert.notEqual(pdfDigest(finalPdf), checksum);
    assert.ok(!finalPdf.includes(Buffer.from("RAW_PRIVATE_MARKER")));
    let proof;
    if (scanner) {
      const pdf = join(scratch, "final.pdf"), key = join(scratch, "test-key.pem"), output = join(scratch, "scan.json");
      await writeFile(pdf, finalPdf, { mode: 0o600 });
      await writeFile(key, privateKey, { mode: 0o600 });
      await execute(process.execPath, ["--import", "tsx", "src/cli/scan-editorial-pdf.ts", scanner, id, pdf, key, output],
        { cwd: process.cwd(), windowsHide: true, timeout: 150000 });
      proof = JSON.parse(await readFile(output, "utf8"));
    } else {
      // CI can exercise cryptographic integration with an ephemeral fixture issuer; not an actual malware test.
      proof = signCleanReceipt({ version: 1, receiptId: randomUUID(), reportId: id, sha256: pdfDigest(finalPdf), sizeBytes: finalPdf.length,
        scannedAt: new Date().toISOString(), definitionsAt: new Date(Date.now() - 60000).toISOString(),
        definitionsVersion: 321, engineVersion: "1.5.5", result: "clean" }, privateKey);
    }
    assert.ok(verifyCleanReceipt(proof, id, finalPdf, publicKey));
    assert.equal((await request("POST", adminRoute + "/file", job.token, {})).statusCode, 401);
    const attached = await request("POST", adminRoute + "/file", editor, {
      filename: "EDITORIAL_PRIVATE_FILENAME.pdf", mimeType: "application/pdf", sizeBytes: finalPdf.length,
      contentBase64: finalPdf.toString("base64"), scanReceipt: proof
    });
    assert.equal(attached.statusCode, 201);
    assert.equal(attached.json().scanStatus, "clean");
    assert.equal((await reportState()).anonymizationStatus, "pending");
    assert.equal((await request("PATCH", adminRoute, editor, {
      title: query, workActivity: "Atividade ocupacional ficticia com exposicao a ruido.",
      technicalSummary: "Resumo tecnico sintetico revisado com evidencia de ruido.",
      conclusionText: "Conclusao ficticia limitada a evidencia ocupacional.",
      sourceName: "EDITORIAL_PRIVATE_SOURCE", creditCost: 1, anonymizationStatus: "sanitized", hasPersonalData: false, isSensitive: false
    })).statusCode, 200);
    const reviewed = await reportState();
    assert.equal(reviewed.creditCost, 1);
    for (const field of ["workActivity", "technicalSummary", "conclusionText"]) {
      assert.ok(reviewed[field].length >= 10);
      assert.ok(!/confirmar na revis/i.test(reviewed[field]));
    }
    assert.equal(reviewed.cboCode, "7825-10");
    assert.equal(reviewed.cnaeCode, "10.11-2/01");
    await hidden();
    assert.equal((await request("POST", adminRoute + "/submit-review", editor, {})).statusCode, 200);
    assert.equal((await request("POST", adminRoute + "/approve", client, {})).statusCode, 403);
    const approved = await request("POST", adminRoute + "/approve", approver, { note: "EDITORIAL_PRIVATE_NOTE" });
    assert.equal(approved.statusCode, 200);
    assert.equal(approved.json().status, "approved");
    assert.equal((await reportState()).reviewedBy, ids.approver);
    await hidden(); // No auto-publish, even after raw and editorial approvals plus a signed clean scan.
    const audit = await db.query("SELECT action,actor_user_id FROM editorial_audit_events WHERE entity_id=$1", [id]);
    assert.ok(audit.rows.some(row => row.action === "report.import_draft_created" && row.actor_user_id === ids.editor));
    assert.ok(audit.rows.some(row => row.action === "report.approve" && row.actor_user_id === ids.approver));
    assert.ok(!audit.rows.some(row => row.action === "report.publish"));
    assert.equal((await request("POST", adminRoute + "/publish", approver, {})).statusCode, 200);
    assert.equal((await reportState()).status, "published");

    const search = await request("POST", "/search", client, { query });
    assert.equal(search.statusCode, 200);
    assert.ok(search.json().items.some((item: { reportId: string; creditCost: number }) => item.reportId === id && item.creditCost === 1));
    assert.ok(!search.body.includes("RAW_PRIVATE_MARKER"));
    assert.equal((await request("GET", clientRoute + "/download", client)).statusCode, 403);
    await db.query("INSERT INTO credit_wallets(user_id,balance) VALUES($1,10) ON CONFLICT(user_id) DO UPDATE SET balance=10", [ids.client]);
    const detail = await request("GET", clientRoute, client);
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.json().creditsRemaining, 9);
    assert.equal(detail.json().sourceName, "Acervo SimilarIA");
    assert.equal(detail.json().reviewNote, null);
    assert.equal(detail.json().file.originalFilename, "laudo.pdf");
    assert.ok(!detail.body.includes("RAW_PRIVATE_MARKER"));
    assert.ok(!detail.body.includes("EDITORIAL_PRIVATE_"));
    const transactionCount = async () => (await db.query("SELECT COUNT(*)::int AS count, COALESCE(SUM(amount),0)::int AS amount FROM credit_transactions WHERE user_id=$1 AND laud_id=$2 AND kind='consumption'", [ids.client, id])).rows[0];
    for (let i = 0; i < 2; i++) {
      const download = await request("GET", clientRoute + "/download", client);
      assert.equal(download.statusCode, 200);
      assert.match(download.headers["content-disposition"] as string, /filename="laudo.pdf"/u);
      assert.deepEqual(download.rawPayload, finalPdf);
    }
    await request("POST", "/search", client, { query });
    assert.deepEqual(await transactionCount(), { count: 1, amount: -1 });
    assert.equal((await db.query("SELECT balance FROM credit_wallets WHERE user_id=$1", [ids.client])).rows[0].balance, 9);
    assert.equal(rawReads.length, 1, "only import verification read raw object; no customer fallback");
    rawRecord = (await db.query("SELECT archived_path, checksum_sha256, approval_status FROM raw_laud_documents WHERE id=$1", [result.documentId])).rows[0];
    assert.equal(rawRecord.checksum_sha256.trim(), checksum);
    assert.equal(rawRecord.approval_status, "approved");
    assert.deepEqual(objects.get("/" + bucket + "/" + importObjectKey(checksum)), raw);
    // Current payment behavior (known product risk): a second detail GET debits a second credit.
    // Capture as evidence, not as an intended future business contract; downloads do not debit.
    const reopened = await request("GET", clientRoute, client);
    assert.equal(reopened.statusCode, 200);
    assert.equal(reopened.json().creditsRemaining, 8);
    assert.deepEqual(await transactionCount(), { count: 2, amount: -2 });
    assert.equal((await db.query("SELECT balance FROM credit_wallets WHERE user_id=$1", [ids.client])).rows[0].balance, 8);
    console.info("Imported path tested with " + (scanner ? "real local ClamAV" : "signed fixture issuer") + "; repeat detail GET reproduced duplicate charge.");
  } finally {
    await app.close();
    await closeDatabase();
    await db.end();
    s3.closeAllConnections();
    await new Promise<void>(resolve => s3.close(() => resolve()));
    await rm(scratch, { recursive: true, force: true });
  }
});