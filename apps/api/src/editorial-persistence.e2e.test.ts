import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "pg";

const databaseUrl = process.env.TEST_EDITORIAL_DATABASE_URL;

async function stop(child?: ChildProcess) {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    child.kill();
    await once(child, "exit");
  }
}

test("editorial metadata, audit and PDF survive a fresh API process", { skip: !databaseUrl, timeout: 55_000 }, async () => {
  assert.ok(databaseUrl);
  const dbUrl = new URL(databaseUrl);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.match(dbUrl.pathname, /^\/similar_editorial_test_[a-z0-9]+$/u, "Use a disposable database that is named specifically for this test");

  const scratch = await mkdtemp(join(tmpdir(), "similar-editorial-e2e-"));
  const database = new Client({ connectionString: databaseUrl });
  await database.connect();
  let child: ChildProcess | undefined;
  let failNextUpload = false;
  const objects = new Map<string, Buffer>();
  const s3 = createServer(async (request, response) => {
    const key = new URL(request.url ?? "", "http://127.0.0.1").pathname;
    if (!key.startsWith("/editorial-fixture/editorial/")) { response.writeHead(404).end(); return; }
    if (request.method === "PUT") {
      const parts = [];
      for await (const part of request) parts.push(Buffer.from(part));
      if (failNextUpload) { response.writeHead(403).end(); return; }
      objects.set(key, Buffer.concat(parts));
      response.writeHead(200).end();
    } else {
      const bytes = objects.get(key);
      if (!bytes) { response.writeHead(404).end(); return; }
      response.writeHead(200, { "content-type": "application/pdf", "content-length": bytes.length });
      response.end(request.method === "HEAD" ? undefined : bytes);
    }
  });
  // A test-only executable is needed on Windows: execFile cannot run a .sh directly.
  const scanner = join(scratch, process.platform === "win32" ? "scanner-fixture.exe" : "scanner.sh");
  if (process.platform === "win32") {
    const source = join(scratch, "scanner-fixture.cs");
    await writeFile(source, 'using System; using System.IO; class TestScanner { static int Main(string[] args) { string path = args[args.Length - 1]; if (File.ReadAllText(path).Contains("FIXTURE_BLOCKED")) return 1; Console.WriteLine(path + ": OK"); return 0; } }');
    const compiler = join(process.env.WINDIR ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
    execFileSync(compiler, ["/nologo", "/target:exe", "/out:" + scanner, source], { stdio: "pipe", windowsHide: true });
  } else {
    await writeFile(scanner, '#!/bin/sh\nfor path do :; done\ncase "$(cat "$path")" in *FIXTURE_BLOCKED*) exit 1;; esac\nprintf "%s: OK\\n" "$path"\n', { mode: 0o700 });
  }
  s3.listen(0, "127.0.0.1");
  await once(s3, "listening");
  try {
    // This guarded test expects the application's migrations to have been run.
    const address = s3.address();
    assert.ok(address && typeof address === "object");
    const testEnv: NodeJS.ProcessEnv = {
      ...process.env, NODE_ENV: "test", EDITORIAL_STORE: "database", EDITORIAL_CLAMSCAN_PATH: scanner, DATABASE_SSL: "false",
      DATABASE_URL: databaseUrl, STORAGE_BUCKET: "editorial-fixture", STORAGE_REGION: "auto",
      STORAGE_ENDPOINT: `http://127.0.0.1:${address.port}`, STORAGE_ACCESS_KEY: "test-only-key",
      STORAGE_SECRET_KEY: "test-only-secret", EMAIL_VERIFICATION_ENABLED: "false", AI_PROVIDER_API_KEY: ""
    };
    const start = async () => {
      const source = `import { createApp } from "./src/app.ts";
        import { hydrateImportedReports } from "./src/modules/reports/store.ts";
        import { verifyEditorialSchema } from "./src/modules/reports/editorial-repository.ts";
        await verifyEditorialSchema(); await hydrateImportedReports();
        const url = await createApp().listen({port:0,host:"127.0.0.1"});
        process.stdout.write("EDITORIAL_READY "+url+"\\n");`;
      child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", source], {
        cwd: process.cwd(), env: testEnv, stdio: ["ignore", "pipe", "pipe"]
      });
      const worker = child;
      return new Promise<string>((resolve, reject) => {
        let output = "";
        worker.stderr?.on("data", (data) => { output += data; });
        worker.stdout?.on("data", (data) => {
          output += data;
          const ready = output.match(/EDITORIAL_READY (http:\/\/127\.0\.0\.1:\d+)/u);
          if (ready) { resolve(ready[1]); }
        });
        worker.once("error", reject);
        worker.once("exit", (code) => reject(new Error(`Api process exited (${code}): ${output.slice(-1700)}`)));
      });
    };

    const legacy = await database.query<{ id: string }>(
      `INSERT INTO raw_laud_documents(checksum_sha256,original_filename,archived_path,size_bytes,approval_status,extraction_status)
       VALUES ($1,'legacy-fixture.pdf','/fixture-not-used.pdf',12,'approved','done') RETURNING id`,
      [crypto.randomUUID().replaceAll("-", "").repeat(2)]
    );
    const legacyId = legacy.rows[0].id;
    const migration = await readFile(join(process.cwd(), "../../infra/db/editorial.sql"), "utf8");
    await database.query(migration);
    await database.query(migration);
    const raw = (await database.query(
      "SELECT approval_status, commercial_status, commercial_report_id FROM raw_laud_documents WHERE id=$1", [legacyId]
    )).rows[0];
    assert.deepEqual(raw, { approval_status: "approved", commercial_status: "unlinked", commercial_report_id: null });

    let host = await start();
    const request = (method: string, route: string, token?: string, body?: unknown) => fetch(`${host}/api/v1${route}`, {
      method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const login = async (role: "admin" | "client") => {
      const response = await request("POST", "/auth/login", undefined, { email: `${role}@similiaria.local`, password: `${role}123` });
      assert.equal(response.status, 200);
      return ((await response.json()) as { session: { token: string } }).session.token;
    };
    let admin = await login("admin");
    let customer = await login("client");

    const created = await request("POST", "/admin/reports", admin, {
      title: "Laudo fictício de persistência editorial", jobTitle: "Função fictícia", cboCode: "7152-10", cnaeCode: "41.20-4-00",
      stateCode: "MG", regionCode: "sudeste", workActivity: "Uma atividade simulada para teste.", documentYear: 2025,
      documentType: "laudo", thesisType: "insalubridade", sourceName: "Fonte fictícia", technicalSummary: "Resumo sem dados reais.",
      conclusionText: "Conclusão fictícia.", harmfulAgentIds: [], isSensitive: false, hasPersonalData: false,
      anonymizationStatus: "sanitized", creditCost: 3
    });
    assert.equal(created.status, 201);
    const { id } = (await created.json()) as { id: string };
    const file = (contents: string) => {
      const bytes = Buffer.from(`%PDF-1.4\n${contents}\n%%EOF`);
      return { filename: "laudo-ficticio.pdf", mimeType: "application/pdf", sizeBytes: bytes.length, contentBase64: bytes.toString("base64") };
    };
    const source = file("PDF local fictício");
    const path = `/admin/reports/${id}`;
    const clientPath = `/reports/${id}`;
    assert.equal((await request("GET", clientPath, customer)).status, 403);
    assert.equal((await request("POST", `${path}/file`, admin, file("FIXTURE_BLOCKED"))).status, 422);
    assert.equal(objects.size, 0);
    failNextUpload = true;
    assert.equal((await request("POST", `${path}/file`, admin, source)).status, 503);
    assert.equal((await database.query("SELECT version FROM editorial_reports WHERE id=$1", [id])).rows[0].version, 1);
    failNextUpload = false;
    const upload = await request("POST", `${path}/file`, admin, source);
    assert.equal(upload.status, 201);
    assert.equal(((await upload.json()) as { scanStatus: string }).scanStatus, "clean");
    const snapshot = (await database.query("SELECT snapshot, version FROM editorial_reports WHERE id=$1", [id])).rows[0];
    assert.equal(snapshot.snapshot.anonymizationStatus, "pending");
    assert.equal(snapshot.version, 2);
    await database.query(`CREATE FUNCTION reject_fixture_update_audit() RETURNS TRIGGER LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action='report.updated' THEN RAISE EXCEPTION 'intentional fixture failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON editorial_audit_events
      FOR EACH ROW EXECUTE FUNCTION reject_fixture_update_audit();`);
    try {
      assert.equal((await request("PATCH", path, admin, { anonymizationStatus: "sanitized" })).status, 500);
      const unchanged = (await database.query("SELECT snapshot, version FROM editorial_reports WHERE id=$1", [id])).rows[0];
      assert.equal(unchanged.version, 2);
      assert.equal(unchanged.snapshot.anonymizationStatus, "pending");
    } finally {
      await database.query("DROP TRIGGER fixture_reject_audit ON editorial_audit_events; DROP FUNCTION reject_fixture_update_audit()");
    }
    assert.equal((await request("PATCH", path, admin, { anonymizationStatus: "sanitized" })).status, 200);
    assert.equal((await request("POST", `${path}/submit-review`, admin, {})).status, 200);
    assert.equal((await request("POST", `${path}/approve`, admin, {})).status, 200);
    const [objectKey, bytes] = Array.from(objects.entries())[0];
    objects.delete(objectKey);
    assert.equal((await request("POST", `${path}/publish`, admin, {})).status, 409);
    objects.set(objectKey, bytes);
    assert.equal((await request("POST", `${path}/publish`, admin, {})).status, 200);

    await stop(child);
    host = await start();
    admin = await login("admin");
    customer = await login("client");
    const reloaded = await request("GET", path, admin);
    assert.equal(((await reloaded.json()) as { status: string }).status, "published");
    const discovered = await request("POST", "/search", customer, { query: "persistência editorial" });
    assert.ok(((await discovered.json()) as { items: { reportId: string }[] }).items.some((item) => item.reportId === id));
    assert.equal((await request("GET", `${clientPath}/download`, customer)).status, 403);
    await database.query("UPDATE credit_wallets SET balance=10 WHERE user_id='seed-client'");
    assert.equal((await request("GET", clientPath, customer)).status, 200);
    const downloaded = await request("GET", `${clientPath}/download`, customer);
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.headers.get("content-type"), "application/pdf");
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
    assert.equal((await request("GET", "/admin/audit", customer)).status, 403);
    const audit = (await (await request("GET", "/admin/audit", admin)).json()) as { items: { action: string; entityId: string }[] };
    assert.equal(audit.items.filter((event) => event.entityId === id && event.action === "report.publish").length, 1);

    failNextUpload = true;
    assert.equal((await request("POST", `${path}/file`, admin, source)).status, 503);
    assert.equal((await request("GET", `${clientPath}/download`, customer)).status, 200);
    failNextUpload = false;
    assert.equal((await request("POST", `${path}/file`, admin, file("PDF de substituição fictício"))).status, 201);
    assert.equal((await request("GET", `${clientPath}/download`, customer)).status, 403);
    assert.equal(((await (await request("GET", path, admin)).json()) as { status: string }).status, "draft");
    assert.equal((await request("POST", `${clientPath}/legal-topics`, customer, {})).status, 403);
  } finally {
    await stop(child);
    s3.closeAllConnections();
    await new Promise<void>((resolve) => s3.close(() => resolve()));
    await database.end();
    await rm(scratch, { recursive: true, force: true });
  }
});
