import { closeDatabase, queryDatabase } from "../db/client";

async function main() {
  const result = await queryDatabase(
    `UPDATE raw_laud_documents
     SET approval_status = 'approved', approved_at = NOW(), updated_at = NOW()
     WHERE extraction_status = 'done' AND approval_status <> 'approved'
     RETURNING id`
  );
  const count = await queryDatabase<{ count: string }>("SELECT COUNT(*)::TEXT AS count FROM raw_laud_documents WHERE approval_status = 'approved'");
  process.stdout.write(`Aprovados nesta execução: ${result.rowCount}; total aprovados: ${count.rows[0]?.count ?? "0"}\n`);
}

main().catch((error) => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; }).finally(closeDatabase);
