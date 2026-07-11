import { closeDatabase } from "../db/client";
import { getIngestionStatus } from "../modules/ingestion/repository";

async function main() {
  const status = await getIngestionStatus();
  process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
