import { env } from "./config/env";
import { verifyOptionalCrmStorageConfig } from "./modules/files/object-storage";
import { verifyCrmDatabase } from "./modules/crm/repository";
import { createApp } from "./app";
import { hydrateImportedReports } from "./modules/reports/store";

async function start() {
  if (env.crmEnabled && env.NODE_ENV === "production") verifyOptionalCrmStorageConfig();
  const app = createApp();
  if (env.crmEnabled && env.CRM_STORE === "database") await verifyCrmDatabase();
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

