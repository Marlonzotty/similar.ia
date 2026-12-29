import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { closeDatabase, queryDatabase, withTransaction } from "../db/client";
import { getPdfStream } from "../modules/files/object-storage";
import { assessRecovery, parseRecoveryPages, recoveryChunks, RECOVERY_VERSION } from "../modules/ingestion/docling-recovery";

const exec = promisify(execFile);
type Row = { id: string; checksum_sha256: string; archived_path: string; updated: string;
  page_count: number | null; };
const BATCH = 20;
const MAX_BYTES = 200 * 1024 * 1024;

function args() {
  const argv = process.argv.slice(2);
  const value = (key: string) => argv[argv.indexOf(key) + 1];
  const applied = argv.includes("--apply");
  const all = argv.includes("--all");
  const limit = argv.includes("--limit") ? Number(value("--limit")) : undefined;
  const after = argv.includes("--after") ? value("--after") : null;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) throw new Error("Use --limit 1..100");
  if (after !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(after)) throw new Error("Invalid --after UUID");
  if (applied && (all === (limit !== undefined))) throw new Error("Select exactly one: --apply --all or --apply --limit N");
  const localManifest = argv.includes("--local-manifest") ? value("--local-manifest") : null;
  const importJobConfig = argv.includes("--import-job-config") ? value("--import-job-config") : null;
  if (argv.includes("--local-manifest") || argv.includes("--import-job-config")) {
    if (!localManifest || !importJobConfig || localManifest.startsWith("--") || importJobConfig.startsWith("--")) throw new Error("Local recovery requires both manifest and import job config");
  }
  if (localManifest && !applied) throw new Error("Select --apply and an explicit limit for local recovery");
  return { applied, all, limit, after, retry: argv.includes("--retry"), localManifest, importJobConfig };
}

async function inventory() {
  const result = await queryDatabase(`SELECT COUNT(*)::int AS total,
    COUNT(*) FILTER (WHERE extraction_status = 'done')::int AS extracted,
    COUNT(*) FILTER (WHERE COALESCE(length(trim(extracted_text)),0) < 100)::int AS weak_text,
    COUNT(*) FILTER (WHERE metadata_json->'doclingRecovery'->>'version'=$1
      AND metadata_json->'doclingRecovery'->>'status'='done')::int AS recovered,
    COUNT(*) FILTER (WHERE metadata_json->'doclingRecovery'->>'version'=$1
      AND (metadata_json->'doclingRecovery'->>'status'='needs_review' OR quality_status='needs_review'))::int AS needs_review,
    COUNT(*) FILTER (WHERE metadata_json->'doclingRecovery'->>'version'=$1
      AND metadata_json->'doclingRecovery'->>'status'='failed')::int AS failed
    FROM raw_laud_documents`, [RECOVERY_VERSION]);
  return result.rows[0];
}

async function recover(row: Row, python: string, artifacts: string, helper: string, localPdf?: string) {
  const directory = await mkdtemp(resolve(tmpdir(), "similar-ocr-"));
  try {
    const pdf = resolve(directory, "input.pdf");
    const output = resolve(directory, "pages.jsonl");
    const hash = createHash("sha256");
    let size = 0;
    const check = new Transform({ transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > MAX_BYTES) return done(new Error("PDF size limit"));
      hash.update(chunk);
      done(null, chunk);
    }});
    await pipeline(localPdf ? createReadStream(localPdf) : await getPdfStream(row.archived_path), check, createWriteStream(pdf, { mode: 0o600, flags: "wx" }));
    if (hash.digest("hex") !== row.checksum_sha256.trim()) throw new Error("Original checksum mismatch");
    // Do not pass API/database/storage credentials or proxy tokens to the OCR process.
    const childEnv: NodeJS.ProcessEnv = { PYTHONUTF8: "1" };
    for (const k of ["PATH", "HOME", "SystemRoot", "WINDIR", "TEMP", "TMPDIR", "TESSDATA_PREFIX", "LANG", "LC_ALL"]) {
      if (process.env[k]) childEnv[k] = process.env[k];
    }
    await exec(python, [helper, pdf, output, "--artifacts", artifacts, "--max-pages", "500"],
      { env: childEnv, timeout: 30 * 60_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    if ((await stat(output)).size > 50 * 1024 * 1024) throw new Error("Extraction size limit");
    const pages = parseRecoveryPages(await readFile(output, "utf8"));
    return await withTransaction(async client => {
      const locked = await client.query<{ updated: string; extracted_text: string | null; checksum_sha256: string; archived_path: string }>(
        "SELECT updated_at::text AS updated, extracted_text, checksum_sha256, archived_path FROM raw_laud_documents WHERE id=$1 FOR UPDATE", [row.id]);
      const current = locked.rows[0];
      if (!current || current.updated !== row.updated || current.checksum_sha256 !== row.checksum_sha256 || current.archived_path !== row.archived_path) return "changed";
      const oldPages = await client.query<{ pageNumber: number; text: string }>(
        'SELECT page_number AS "pageNumber", text_content AS text FROM raw_laud_pages WHERE document_id=$1 ORDER BY page_number', [row.id]);
      const assessment = assessRecovery(pages, { pageCount: row.page_count, text: current.extracted_text, oldPages: oldPages.rows });
      const marker = { version: RECOVERY_VERSION, status: assessment.accept ? "done" : "needs_review",
        reason: assessment.accept ? null : assessment.reason, pageCount: pages.length, processedAt: new Date().toISOString() };
      if (!assessment.accept) {
        // Keep the entire prior extraction, statuses and published catalogue intact.
        await client.query("UPDATE raw_laud_documents SET metadata_json=COALESCE(metadata_json,'{}'::jsonb)||jsonb_build_object('doclingRecovery',$2::jsonb), updated_at=NOW() WHERE id=$1", [row.id, JSON.stringify(marker)]);
        return "needs_review";
      }
      const changed = assessment.text !== current.extracted_text;
      const rebuild = changed || oldPages.rows.length !== pages.length ||
        oldPages.rows.some((p, i) => p.pageNumber !== pages[i]?.pageNumber || p.text !== pages[i]?.text);
      if (rebuild) {
        await client.query("DELETE FROM raw_laud_pages WHERE document_id=$1", [row.id]);
        await client.query("DELETE FROM raw_laud_chunks WHERE document_id=$1", [row.id]);
        for (const p of pages) {
          await client.query("INSERT INTO raw_laud_pages (document_id,page_number,text_content,character_count,alphanumeric_ratio,quality_status) VALUES ($1,$2,$3,$4,$5,$6)",
            [row.id,p.pageNumber,p.text,p.characterCount,p.alphanumericRatio,p.qualityStatus]);
        }
        for (const c of recoveryChunks(pages)) {
          await client.query("INSERT INTO raw_laud_chunks (document_id,chunk_index,page_start,page_end,text_content) VALUES ($1,$2,$3,$4,$5)",
            [row.id,c.index,c.pageStart,c.pageEnd,c.text]);
        }
      }
      await client.query(`UPDATE raw_laud_documents SET
        extracted_text=$2, text_character_count=$3, page_count=$4,
        detected_text_pages=$5, detected_sparse_pages=$6, extraction_status='done', ocr_applied=true, ocr_status='done',
        quality_status=$7, quality_notes=$8,
        analysis_status=CASE WHEN $9 THEN 'pending' ELSE analysis_status END,
        embedding_status=CASE WHEN $12 THEN 'pending' ELSE embedding_status END,
        analysis_text=CASE WHEN $9 THEN NULL ELSE analysis_text END,
        analysis_model=CASE WHEN $9 THEN NULL ELSE analysis_model END,
        metadata_json=COALESCE(metadata_json,'{}'::jsonb)||jsonb_build_object('doclingRecovery',$10::jsonb)
          || CASE WHEN $9 THEN jsonb_build_object('catalogPreview',$11::jsonb) ELSE '{}'::jsonb END,
        last_error=NULL, updated_at=NOW()
        WHERE id=$1`, [row.id, assessment.text, assessment.useful, pages.length,
          pages.filter(p=>p.qualityStatus==="textual").length,pages.filter(p=>p.qualityStatus!=="textual").length,
          assessment.qualityStatus,assessment.notes,changed,JSON.stringify(marker),JSON.stringify(assessment.preview),rebuild]);
      return "done";
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function main() {
  const options = args();
  console.log(JSON.stringify({ event: "inventory", ...await inventory() }));
  if (!options.applied) return;
  const python = process.env.DOCLING_PYTHON;
  const artifacts = process.env.DOCLING_ARTIFACTS_PATH;
  if (!python || !artifacts) throw new Error("DOCLING_PYTHON and DOCLING_ARTIFACTS_PATH required");
  const root = basename(process.cwd()).toLowerCase() === "api" ? resolve(process.cwd(), "../..") : process.cwd();
  const helper = resolve(root, "scripts/docling_extract.py");
  if (!(await stat(artifacts)).isDirectory()) throw new Error("Local artifacts directory required");
  // An explicit local manifest can repair only pending, failed documents from the specified new import job.
  // Match the original by SHA-256 twice (inventory and extraction), never replace a storage object.
  const localFiles = new Map<string, string>();
  let localJobId: string | null = null;
  if (options.localManifest && options.importJobConfig) {
    const config = JSON.parse(await readFile(options.importJobConfig, "utf8")) as { id?: unknown };
    if (typeof config.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(config.id)) throw new Error("Invalid import job id");
    localJobId = config.id;
    const entries = JSON.parse(await readFile(options.localManifest, "utf8")) as unknown;
    if (!Array.isArray(entries) || !entries.length || entries.length > 1500) throw new Error("Invalid local manifest");
    for (const entry of entries) {
      if (!entry || typeof entry.path !== "string") throw new Error("Invalid local file path");
      const path = resolve(entry.path);
      const info = await stat(path);
      if (!info.isFile() || info.size < 1 || info.size > MAX_BYTES) throw new Error("Invalid local PDF size");
      const hash = createHash("sha256");
      for await (const part of createReadStream(path)) hash.update(part);
      localFiles.set(hash.digest("hex"), path);
    }
  }
  let cursor = options.after;
  let attempts = 0;
  const counts = { done: 0, needs_review: 0, changed: 0, failed: 0 };
  while (options.all || attempts < options.limit!) {
    const limit = options.all ? BATCH : Math.min(BATCH, options.limit! - attempts);
    const result = await queryDatabase<Row>(`SELECT id, checksum_sha256, archived_path, updated_at::text AS updated, page_count
      FROM raw_laud_documents
      WHERE ($1::uuid IS NULL OR id>$1)
      AND ($2 OR NOT (COALESCE(metadata_json->'doclingRecovery'->>'version','')=$3
        AND COALESCE(metadata_json->'doclingRecovery'->>'status','')='done'))
      AND ($5::text IS NULL OR (metadata_json->>'importJobId'=$5 AND ocr_status='failed'
        AND approval_status='pending' AND commercial_status='unlinked' AND checksum_sha256::text=ANY($6::text[])))
      ORDER BY id LIMIT $4`, [cursor, options.retry, RECOVERY_VERSION, limit, localJobId, [...localFiles.keys()]]);
    if (!result.rows.length) break;
    for (const row of result.rows) {
      attempts++;
      cursor = row.id;
      try {
        const localPdf = localFiles.get(row.checksum_sha256.trim());
        if (localJobId && !localPdf) throw new Error("Local PDF not in manifest");
        const status = await recover(row, python, resolve(artifacts), helper, localPdf);
        counts[status]++;
        console.log(JSON.stringify({ event: "document", id: row.id, status }));
      } catch {
        // No document text, path, error detail or credentials in operational logs.
        counts.failed++;
        try {
          await queryDatabase(`UPDATE raw_laud_documents
            SET metadata_json=COALESCE(metadata_json,'{}'::jsonb)||jsonb_build_object('doclingRecovery',$2::jsonb), updated_at=NOW()
            WHERE id=$1 AND updated_at::text=$3`, [row.id, JSON.stringify({ version:RECOVERY_VERSION, status:"failed", reason:"worker_failed", processedAt:new Date().toISOString() }),row.updated]);
        } catch { /* no sensitive error output; retry the document later */ }
        console.log(JSON.stringify({ event: "document", id: row.id, status: "failed" }));
      }
    }
  }
  console.log(JSON.stringify({ event: "complete", attempts, lastId: cursor, ...counts, inventory: await inventory() }));
  if (counts.failed || counts.changed || counts.needs_review) process.exitCode = 2;
}
main().catch(() => { console.error("Recovery could not proceed; verify configuration and connectivity."); process.exitCode = 1; }).finally(closeDatabase);
