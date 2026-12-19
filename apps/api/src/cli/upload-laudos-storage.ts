import { access } from "node:fs/promises";
import { closeDatabase, queryDatabase } from "../db/client";
import { putPdf } from "../modules/files/object-storage";
import { migrateLaudoFiles } from "./plan-laudo-storage";

type Row = { id: string; checksum_sha256: string; archived_path: string; searchable_pdf_path: string | null };

async function exists(path: string) {
  try { await access(path); return true; } catch { return false; }
}

async function main() {
  const bucket = process.env.STORAGE_BUCKET;
  if (!bucket) throw new Error("STORAGE_BUCKET is required");
  const rows = await queryDatabase<Row>("SELECT id, checksum_sha256, archived_path, searchable_pdf_path FROM raw_laud_documents ORDER BY created_at");
  let migrated = 0;
  let unchanged = 0;
  let failed = 0;
  for (const row of rows.rows) {
    try {
      const { archivedPath, searchablePdfPath } = await migrateLaudoFiles(row, bucket, { exists, put: putPdf });
      if (archivedPath === row.archived_path && searchablePdfPath === row.searchable_pdf_path) {
        unchanged += 1;
        continue;
      }
      const result = await queryDatabase(
        `UPDATE raw_laud_documents SET archived_path = $2, searchable_pdf_path = $3, updated_at = NOW()
          WHERE id = $1 AND archived_path = $4 AND searchable_pdf_path IS NOT DISTINCT FROM $5`,
        [row.id, archivedPath, searchablePdfPath, row.archived_path, row.searchable_pdf_path]
      );
      if (result.rowCount !== 1) throw new Error("Row changed during migration");
      migrated += 1;
    } catch {
      failed += 1;
      process.stderr.write(`Storage: falha no registro ${row.id}. Referências não alteradas por esta execução.\n`);
    }
  }
  process.stdout.write(`Storage: ${migrated} migrado(s), ${unchanged} sem alteração, ${failed} com falha.\n`);
  if (failed > 0) process.exitCode = 1;
}

main().catch(() => {
  process.stderr.write("Storage: não foi possível iniciar a migração. Confira a configuração e a conexão.\n");
  process.exitCode = 1;
}).finally(closeDatabase);
