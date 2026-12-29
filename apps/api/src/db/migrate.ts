import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { closeDatabase, withTransaction } from "./client";

async function main() {
  const ingestion = await readFile(resolve(process.cwd(), "../../infra/db/ingestion.sql"), "utf8");
  const crm = await readFile(resolve(process.cwd(), "../../infra/db/crm.sql"), "utf8");
  const editorial = await readFile(resolve(process.cwd(), "../../infra/db/editorial.sql"), "utf8");
  const imports = await readFile(resolve(process.cwd(), "../../infra/db/import-jobs.sql"), "utf8");
  await withTransaction(async (client) => {
    await client.query(ingestion);
    await client.query(crm);
    await client.query(editorial);
    await client.query(imports);
  });
  process.stdout.write("Ingestion, CRM and editorial database schemas are ready.\n");
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
