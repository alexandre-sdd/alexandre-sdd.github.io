import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { warmUp } from "@portfolio/interview-core";

const config = loadConfig();
const app = buildApp(config);

app
  .listen({
    host: config.host,
    port: config.port
  })
  .then(() => {
    console.log(`Interview API listening on http://${config.host}:${config.port}`);
    // Load the local models now, so the first visitor does not wait for them.
    if (!config.useMockResponses) void warmUp();
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
