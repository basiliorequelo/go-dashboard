import "dotenv/config";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { closePool } from "./db.js";

const config = loadConfig();
const server = createApp(config).listen(config.port, () => {
  console.log(
    JSON.stringify({
      event: "api_started",
      port: config.port,
      mode: config.demoMode ? "demo" : "live",
    }),
  );
});

async function shutdown() {
  server.close();
  await closePool();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
