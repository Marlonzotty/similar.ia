import { env } from "./config/env";
import { createApp } from "./app";
import { hydrateImportedReports } from "./modules/reports/store";

async function start() {
  const app = createApp();
  await hydrateImportedReports();

  await app.listen({
    port: env.PORT,
    host: "0.0.0.0"
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});

