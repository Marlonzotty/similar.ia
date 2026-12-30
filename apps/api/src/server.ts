import { env } from "./config/env";
import { verifyOptionalCrmStorageConfig, verifyEditorialStorageConfig } from "./modules/files/object-storage";
import { prepareCrmDatabase } from "./modules/crm/repository";
import { createApp } from "./app";
import { hydrateImportedReports } from "./modules/reports/store";

import { prepareEditorialSchema } from "./modules/reports/editorial-repository";

async function start() {
  if (env.EDITORIAL_STORE === "database") {
    verifyEditorialStorageConfig();
    await prepareEditorialSchema();
  }
  if (env.crmEnabled && env.NODE_ENV === "production") verifyOptionalCrmStorageConfig();
  const app = createApp();
  if (env.crmEnabled && env.CRM_STORE === "database" && await prepareCrmDatabase()) {
    app.log.info("CRM optional column migration completed");
  }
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

