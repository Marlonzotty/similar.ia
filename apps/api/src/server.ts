import { env } from "./config/env";
import { createApp } from "./app";

async function start() {
  const app = createApp();

  await app.listen({
    port: env.PORT,
    host: "0.0.0.0"
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});

