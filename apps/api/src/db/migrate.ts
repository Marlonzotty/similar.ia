import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { closeDatabase, withTransaction } from "./client";

async function main() {
  const ingestion = await readFile(resolve(process.cwd(), "../../infra/db/ingestion.sql"), "utf8");
  const crm = await readFile(resolve(process.cwd(), "../../infra/db/crm.sql"), "utf8");
  await withTransaction(async (client) => {
    await client.query(ingestion);
    await client.query(crm);
  });
  process.stdout.write("Ingestion and CRM database schemas are ready.\n");
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
