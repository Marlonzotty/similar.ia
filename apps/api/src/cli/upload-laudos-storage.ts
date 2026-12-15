import { access } from "node:fs/promises";
import { closeDatabase, queryDatabase } from "../db/client";
import { putPdf } from "../modules/files/object-storage";

type Row = { id: string; checksum_sha256: string; archived_path: string; searchable_pdf_path: string | null };

async function exists(path: string) {
  try { await access(path); return true; } catch { return false; }
}

async function main() {
  const bucket = process.env.STORAGE_BUCKET;
  if (!bucket) throw new Error("STORAGE_BUCKET is required");
  const rows = await queryDatabase<Row>("SELECT id, checksum_sha256, archived_path, searchable_pdf_path FROM raw_laud_documents ORDER BY created_at");
  let done = 0;
  for (const row of rows.rows) {
    const originalKey = `originals/${row.checksum_sha256.slice(0, 2)}/${row.checksum_sha256}.pdf`;
    const originalPath = row.archived_path;
    if (await exists(originalPath)) await putPdf(originalKey, originalPath);
    let searchableKey: string | null = null;
    if (row.searchable_pdf_path && await exists(row.searchable_pdf_path)) {
      searchableKey = `searchable/${row.checksum_sha256.slice(0, 2)}/${row.checksum_sha256}.pdf`;
      await putPdf(searchableKey, row.searchable_pdf_path);
    }
    if (!(await exists(originalPath))) throw new Error(`Arquivo não encontrado: ${originalPath}`);
    await queryDatabase(
      "UPDATE raw_laud_documents SET archived_path = $2, searchable_pdf_path = $3, updated_at = NOW() WHERE id = $1",
      [row.id, `r2://${bucket}/${originalKey}`, searchableKey ? `r2://${bucket}/${searchableKey}` : null]
    );
    done += 1;
    if (done % 10 === 0 || done === rows.rows.length) process.stdout.write(`Storage: ${done}/${rows.rows.length}\n`);
  }
}

main().catch((error) => { process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`); process.exitCode = 1; }).finally(closeDatabase);
