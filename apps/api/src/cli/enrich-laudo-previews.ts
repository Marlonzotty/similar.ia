import { closeDatabase, queryDatabase } from "../db/client";
import { enrichCatalogPreview } from "../modules/ingestion/catalog-preview-service";
import { z } from "zod";

async function main() {
  const args = process.argv.slice(2);
  const read = (name: string) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  const limit = z.coerce.number().int().min(1).max(100).parse(read("--limit"));
  const after = z.string().uuid().optional().parse(read("--after"));
  const rows = await queryDatabase<{ id: string }>(
    `SELECT id FROM raw_laud_documents WHERE extraction_status = 'done'
     AND approval_status = 'approved' AND commercial_status = 'published'
     AND ($1::uuid IS NULL OR id > $1::uuid) ORDER BY id LIMIT $2`,
    [after ?? null, limit]
  );
  if (!args.includes("--apply-ai")) {
    process.stdout.write(`${rows.rowCount} laudos no lote. Use --apply-ai para iniciar chamadas pagas, nenhuma chamada feita.\\n`);
    return;
  }
  let last: string | null = null;
  for (const { id } of rows.rows) {
    const result = await enrichCatalogPreview(id);
    process.stdout.write(`Prévia ${id}: ${result.kind}\\n`);
    if (["no_key", "provider_failed", "busy", "changed"].includes(result.kind)) {
      process.exitCode = 1;
      break;
    }
    last = id;
  }
  process.stdout.write(`Último ID concluído: ${last ?? after ?? "nenhum"}. Use --after para continuar; reinicie a API para recarregar o acervo.\\n`);
}
main().catch(() => {
  process.stderr.write("Falha ao executar lote de prévias. Confira os argumentos e a conexão.\\n");
  process.exitCode = 1;
}).finally(closeDatabase);
