import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { closeDatabase, queryDatabase } from "./client";

async function main() {
  const schemaPath = resolve(process.cwd(), "../../infra/db/ingestion.sql");
  const sql = await readFile(schemaPath, "utf8");
  await queryDatabase(sql);
  process.stdout.write("Ingestion database schema is ready.\n");
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
